export function isWorkspaceOwner(user) { return user?.isOwner === true; }
export function roleCanEdit(role) { return role?.canEdit === true; }
export function roleCanManageTeam(role, user) { return isWorkspaceOwner(user) || role?.canManageTeam === true; }
export function roleHasModule(role, module) { return Array.isArray(role?.modules) && role.modules.includes(module); }
