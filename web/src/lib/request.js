// Inputs state -> API request body (shared by /api/simulate and /api/animation).
export const toRequest = (inputs) => ({
  plant: inputs.plant,
  c0_mg_l: inputs.c0,
  flow_m3_day: inputs.flow,
  limit_mg_l: inputs.limit,
  removal: inputs.removal,
  kinetic: inputs.kinetic,
  reactor: inputs.reactor,
  tau_hours: inputs.tau,
  custom: inputs.custom,
})
