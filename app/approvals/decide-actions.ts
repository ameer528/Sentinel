"use server";

import { decideRequest } from "./actions";

// Each button calls its own action, so the decision never depends on
// the browser sending the button's value.
export async function approveRequest(formData: FormData) {
  const data = new FormData();
  data.set("id", String(formData.get("id") ?? ""));
  data.set("note", String(formData.get("note") ?? ""));
  data.set("decision", "approved");
  await decideRequest(data);
}

export async function rejectRequest(formData: FormData) {
  const data = new FormData();
  data.set("id", String(formData.get("id") ?? ""));
  data.set("note", String(formData.get("note") ?? ""));
  data.set("decision", "rejected");
  await decideRequest(data);
}
