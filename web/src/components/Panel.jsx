// A titled glass panel used by the analysis views.
export default function Panel({ title, description, children, className = '', tile = false }) {
  return (
    <section className={`${tile ? 'glass-tile' : 'glass'} flex min-w-0 flex-col gap-4 p-6 ${className}`}>
      {(title || description) && (
        <header className="max-w-[72ch]">
          {title && <h2 className="font-serif text-[22px] leading-tight text-mist">{title}</h2>}
          {description && <p className="mt-1.5 text-[13px] leading-relaxed text-haze">{description}</p>}
        </header>
      )}
      {children}
    </section>
  )
}
