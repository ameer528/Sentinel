"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { clean } from "@/lib/text";
import {
  POLICY_KEYS,
  canCreate,
  canDecide,
  canTransition,
  checkLimits,
  isApprover,
  parsePolicy,
  parseTransferPayload,
  solToLamports,
  validatePaymentRequest,
  validatePolicy,
  validateTransferRequest,
} from "@/lib/approvals";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

async function loadPolicy(orgId: string) {
  const rows = await db.orgSetting.findMany({ where: { orgId, key: { startsWith: "approval." } } });
  return parsePolicy(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

// Payment amounts already approved (or simulated) in the last 24 hours.
async function committedTodayMinor(orgId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await db.approvalRequest.findMany({
    where: { orgId, kind: "payment", status: { in: ["approved", "executed", "simulated"] }, updatedAt: { gte: since } },
    select: { amountMinor: true },
  });
  return rows.reduce((sum, r) => sum + (r.amountMinor ?? 0), 0);
}

async function audit(orgId: string, userId: string, action: string, entityId: string, detail: string) {
  await db.auditLog.create({ data: { orgId, userId, action, entity: "ApprovalRequest", entityId, detail } });
}

const intentOf = (formData: FormData) => (formData.get("intent") === "draft" ? "draft" : "pending_approval");

export async function createPaymentRequest(formData: FormData) {
  const { user, org, role } = await getContext();
  if (!canCreate(role)) fail("/approvals/new", "Your role cannot create requests.");

  const r = validatePaymentRequest(Object.fromEntries(formData));
  if (!r.ok) fail("/approvals/new", r.errors.join(" "));

  const policy = await loadPolicy(org.id);
  const problems = checkLimits({ kind: "payment", amountMinor: r.value.amountMinor }, policy, null);
  if (problems.length > 0) fail("/approvals/new", problems.join(" "));

  const intent = intentOf(formData);
  const created = await db.approvalRequest.create({
    data: {
      orgId: org.id,
      requestedById: user.id,
      kind: "payment",
      title: r.value.title,
      amountMinor: r.value.amountMinor,
      currency: org.currency,
      status: intent,
      simulated: true,
      payload: JSON.stringify(r.value.payload),
      isDemo: org.isDemo,
    },
  });
  await audit(org.id, user.id, "approval.create", created.id, `${created.title} (${intent})`);
  revalidatePath("/approvals");
  redirect(`/approvals/${created.id}`);
}

export async function createTransferRequest(formData: FormData) {
  const { user, org, role } = await getContext();
  if (!canCreate(role)) fail("/approvals/new", "Your role cannot create requests.");

  const r = validateTransferRequest(Object.fromEntries(formData));
  if (!r.ok) fail("/approvals/new", r.errors.join(" "));

  const policy = await loadPolicy(org.id);
  const problems = checkLimits({ kind: "solana_transfer", lamports: r.value.lamports }, policy, null);
  if (problems.length > 0) fail("/approvals/new", problems.join(" "));

  const intent = intentOf(formData);
  const created = await db.approvalRequest.create({
    data: {
      orgId: org.id,
      requestedById: user.id,
      kind: "solana_transfer",
      title: r.value.title,
      amountMinor: null,
      currency: "SOL",
      status: intent,
      simulated: true,
      payload: JSON.stringify(r.value.payload),
      isDemo: org.isDemo,
    },
  });
  await audit(org.id, user.id, "approval.create", created.id, `${created.title} (${intent})`);
  revalidatePath("/approvals");
  redirect(`/approvals/${created.id}`);
}

export async function submitRequest(formData: FormData) {
  const { user, org, role } = await getContext();
  const id = clean(formData.get("id"), 100);
  const req = await db.approvalRequest.findFirst({ where: { id, orgId: org.id } });
  if (!req) fail("/approvals", "Request not found.");
  const path = `/approvals/${req.id}`;

  if (!canTransition(req.status, "pending_approval")) fail(path, "Only drafts can be submitted.");
  if (req.requestedById !== user.id && !isApprover(role)) fail(path, "Only the requester or an admin can submit this draft.");

  // The status check inside the update stops double submissions.
  const done = await db.approvalRequest.updateMany({
    where: { id: req.id, orgId: org.id, status: "draft" },
    data: { status: "pending_approval" },
  });
  if (done.count !== 1) fail(path, "This request has already changed.");

  await audit(org.id, user.id, "approval.submit", req.id, req.title);
  revalidatePath("/approvals");
  redirect(path);
}

export async function decideRequest(formData: FormData) {
  const { user, org, role } = await getContext();
  const id = clean(formData.get("id"), 100);
  const raw = formData.get("decision");
  const decision = raw === "approved" ? "approved" : raw === "rejected" ? "rejected" : null;
  const note = clean(formData.get("note"), 300);

  const req = await db.approvalRequest.findFirst({ where: { id, orgId: org.id } });
  if (!req) fail("/approvals", "Request not found.");
  const path = `/approvals/${req.id}`;
  if (!decision) fail(path, "Choose approve or reject.");
  if (!canTransition(req.status, decision)) fail(path, "This request is no longer waiting for approval.");

  const approverCount = await db.membership.count({ where: { orgId: org.id, role: { in: ["owner", "admin"] } } });
  const verdict = canDecide({ role, userId: user.id, requesterId: req.requestedById, approverCount });
  if (!verdict.ok) fail(path, verdict.reason);

  // Approving re-checks the spending policy at the moment of approval.
  if (decision === "approved") {
    const policy = await loadPolicy(org.id);
    let problems: string[] = [];
    if (req.kind === "payment" && req.amountMinor !== null) {
      problems = checkLimits({ kind: "payment", amountMinor: req.amountMinor }, policy, await committedTodayMinor(org.id));
    } else if (req.kind === "solana_transfer") {
      const t = parseTransferPayload(req.payload);
      const lamports = t ? solToLamports(t.amountSol) : null;
      if (lamports === null) fail(path, "The transfer details are unreadable. Please reject this request.");
      problems = checkLimits({ kind: "solana_transfer", lamports }, policy, null);
    }
    if (problems.length > 0) fail(path, problems.join(" "));
  }

  // The status check inside the update means two people cannot both decide the same request.
  const done = await db.approvalRequest.updateMany({
    where: { id: req.id, orgId: org.id, status: "pending_approval" },
    data: { status: decision },
  });
  if (done.count !== 1) fail(path, "Someone else already decided this request.");

  await db.approvalDecision.create({
    data: { requestId: req.id, decidedById: user.id, decision, note: note || null },
  });
  const detail = [
    req.title,
    verdict.selfApproval ? "self-approved (sole approver)" : null,
    note ? `note: ${note}` : null,
  ].filter(Boolean).join(" | ");
  await audit(org.id, user.id, `approval.${decision}`, req.id, detail);

  revalidatePath("/approvals");
  redirect(path);
}

export async function runSimulation(formData: FormData) {
  const { user, org, role } = await getContext();
  const id = clean(formData.get("id"), 100);
  const req = await db.approvalRequest.findFirst({ where: { id, orgId: org.id } });
  if (!req) fail("/approvals", "Request not found.");
  const path = `/approvals/${req.id}`;

  if (!isApprover(role)) fail(path, "Only owners and admins can run a request.");
  if (!canTransition(req.status, "simulated")) fail(path, "Only approved requests can be run.");

  // Simulation only. No money moves and no blockchain transaction is sent.
  const done = await db.approvalRequest.updateMany({
    where: { id: req.id, orgId: org.id, status: "approved" },
    data: { status: "simulated", simulated: true },
  });
  if (done.count !== 1) fail(path, "This request has already been run.");

  await audit(org.id, user.id, "approval.simulated", req.id, `SIMULATED: ${req.title}. No funds moved.`);
  revalidatePath("/approvals");
  redirect(path);
}

export async function updatePolicy(formData: FormData) {
  const { user, org, role } = await getContext();
  if (!isApprover(role)) fail("/approvals/policy", "Only owners and admins can change spending limits.");

  const v = validatePolicy(Object.fromEntries(formData));
  if (!v.ok) fail("/approvals/policy", v.errors.join(" "));

  const entries: [string, string][] = [
    [POLICY_KEYS.perRequest, String(v.value.perRequestMinor)],
    [POLICY_KEYS.daily, String(v.value.dailyMinor)],
    [POLICY_KEYS.maxSol, v.value.maxSolLamports.toString()],
  ];
  for (const [key, value] of entries) {
    await db.orgSetting.upsert({
      where: { orgId_key: { orgId: org.id, key } },
      create: { orgId: org.id, key, value },
      update: { value },
    });
  }
  await db.auditLog.create({
    data: { orgId: org.id, userId: user.id, action: "policy.update", entity: "OrgSetting", detail: entries.map(([k, val]) => `${k}=${val}`).join(", ") },
  });
  redirect("/approvals/policy?saved=1");
                                    }
