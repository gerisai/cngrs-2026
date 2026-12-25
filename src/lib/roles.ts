// "superadmin" es un admin que además puede crear, editar y eliminar staff.
// "seguridad" ve el panel pero no puede cambiar nada.
export const STAFF_ROLES = ["admin", "superadmin"] as const;
export const PANEL_ROLES = [...STAFF_ROLES, "seguridad"] as const;

// Puede entrar al panel de administración
export function isAdminRole(role: string) {
  return (PANEL_ROLES as readonly string[]).includes(role);
}

// Además puede hacer cambios
export function canWrite(role: string) {
  return (STAFF_ROLES as readonly string[]).includes(role);
}
