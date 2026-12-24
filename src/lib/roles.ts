// "superadmin" es un admin que además puede crear, editar y eliminar staff
export const STAFF_ROLES = ["admin", "superadmin"] as const;

export function isAdminRole(role: string) {
  return (STAFF_ROLES as readonly string[]).includes(role);
}
