'use client'
export default function Problem({ reset }: { reset: () => void }) { return <main id="main"><h1>Something went wrong</h1><p>Nothing you saved before this is lost.</p><p><button className="main" onClick={reset}>Try again</button></p></main> }
