export type StoreWorkspaceRole = {
  role: "admin" | "kasir";
  scope: "store" | "branch";
};

/** Resolve the effective workspace from the store role and active branch role. */
export function resolveStoreWorkspaceRole(
  storeRole: string,
  branchRole: string | null | undefined,
): StoreWorkspaceRole | null {
  if (storeRole === "admin") return { role: "admin", scope: "store" };
  if (storeRole === "kasir" && branchRole === "admin") return { role: "admin", scope: "branch" };
  if (storeRole === "kasir") return { role: "kasir", scope: "branch" };
  return null;
}
