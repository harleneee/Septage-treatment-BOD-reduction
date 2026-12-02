// Under "Fail" for systems other than Baliwag (Singh et al., Maynilad, and Custom
// runs started from them). Their sources report no retention time for the
// biological stage, so no time can be suggested without inventing one. Instead
// this gives the share stage 3 must remove for the treated water to just meet
// the limit, with every other stage kept as set:
//   eta3_req = 1 - C_limit / (C0 * prod over i != 3 of (1 - eta_i))
const BIO = 2

// Uses the stages of the run on screen (stages[i].removal_fraction is what each
// stage actually removes, including stage 3 when the kinetics toggle is on).
export function shareNeeded(stages, limit) {
  const c0 = stages[0].bod_in_mg_l
  const others = stages.reduce((a, st, i) => (i === BIO ? a : a * (1 - st.removal_fraction)), 1)
  const withoutBio = c0 * others          // BOD left by the other stages alone
  if (withoutBio <= limit) return { needsBio: false, withoutBio }
  return { needsBio: true, withoutBio, now: stages[BIO].removal_fraction, required: 1 - limit / withoutBio }
}

export default function ShareNeeded({ stages, limit }) {
  const s = shareNeeded(stages, limit)
  const p = (x) => <strong className="font-semibold text-mist">{(x * 100).toFixed(1)}%</strong>
  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-white/10 pt-3">
      <p className="text-[12.5px] leading-relaxed text-haze">
        {s.needsBio
          ? <>To pass, stage 3 (biological treatment) must remove at least {p(s.required)} of the BOD that reaches it (now {p(s.now)}).</>
          : <>The other stages alone bring this septage under the limit.</>}
      </p>
      <p className="text-[11.5px] text-faint">
        This system's source reports no time for its biological stage, so the suggestion is given as a share, not in hours.
      </p>
    </div>
  )
}
