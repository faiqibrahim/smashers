/** Centralized React Query keys so invalidation stays consistent across hooks. */
export const queryKeys = {
  config: ["config"] as const,
  bookings: ["bookings"] as const,
  users: ["users"] as const,
  registrations: ["registrations"] as const,
  session: ["session"] as const,
  profile: ["profile"] as const,
  staffAuth: ["staffAuth"] as const,
  leagues: ["leagues"] as const,
};
