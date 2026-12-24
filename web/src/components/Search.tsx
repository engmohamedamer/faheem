type S = { query: string; answer: string; sources: { title: string; url: string }[]; suggestions?: string };

// What Faheem found on the internet, numbered so «افتح أول مصدر» matches the list.
export function SearchCard({ s, onClose }: { s: S; onClose: () => void }) {
  return (
    <section className="card search">
      <div className="card-h"><span className="tag">بحث · {s.query}</span><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      <p className="answer" dir="auto">{s.answer}</p>
      <ol>{s.sources.map(x => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></li>)}</ol>
      {/* Google's own search suggestions: outside HTML, so it stays in a frame that cannot run scripts or touch the page */}
      {s.suggestions && <iframe title="اقتراحات بحث Google" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={`<base target="_blank">${s.suggestions}`} />}
    </section>
  );
}
