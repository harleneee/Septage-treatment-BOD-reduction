// Still clean-water background: one frame of the landing page's video, blurred and
// darkened. Kept still so it does not pull attention from the charts and numbers.
export default function Background() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <img src="/water-poster.jpg" alt="" className="h-full w-full scale-110 object-cover blur-[6px]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,16,24,.62),rgba(4,22,32,.42)_45%,rgba(3,14,22,.78))]" />
    </div>
  )
}
