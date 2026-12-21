export type Role = 'OWNER' | 'ADMIN' | 'PROJECT_MANAGER' | 'DEVELOPER'
export type Item = { id: string; name: string; members?: { role: Role }[] }
export type Member = { userId: string; name: string; email: string; role: Role }
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
export type Card = {
  id: string; title: string; priority: Priority; assigneeId: string | null;
  columnId: string; description: string | null; dueDate: string | null; position: number;
}
export type Column = { id: string; name: string; position: number; tasks: Card[] }
export type Board = { id: string; name: string; columns: Column[] }
