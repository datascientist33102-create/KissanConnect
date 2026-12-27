import type { Me } from "../../app/useMe";

export type PanelName = "farmer" | "expert" | "admin";

/** The role stored with the account decides which panel belongs to it. */
export const PANEL_OF: Record<Me["role"], PanelName> = { farmer: "farmer", reviewer: "expert", admin: "admin" };
