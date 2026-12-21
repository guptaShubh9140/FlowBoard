export const roleName = (role: string) => role.toLowerCase().split('_').map(word => word[0]?.toUpperCase() + word.slice(1)).join(' ')
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.'
