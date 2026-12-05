"use server";

import { createPaymentRequest, createTransferRequest } from "./actions";

// Each button calls its own action, so the choice between "draft" and "submit"
// never depends on the browser sending the button's value.
function withIntent(formData: FormData, intent: "draft" | "pending_approval") {
  const data = new FormData();
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") data.set(key, value);
  }
  data.set("intent", intent);
  return data;
}

export async function createPaymentDraft(formData: FormData) {
  await createPaymentRequest(withIntent(formData, "draft"));
}

export async function createPaymentSubmit(formData: FormData) {
  await createPaymentRequest(withIntent(formData, "pending_approval"));
}

export async function createTransferDraft(formData: FormData) {
  await createTransferRequest(withIntent(formData, "draft"));
}

export async function createTransferSubmit(formData: FormData) {
  await createTransferRequest(withIntent(formData, "pending_approval"));
}
