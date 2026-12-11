/**
 * Keeps a single-column page (the Mass, a prayer) at a readable width on a laptop, where the main area is wide enough
 * for two columns. Changes nothing on a phone or iPad portrait.
 */
export function Column({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`mx-auto w-full desk:max-w-[46rem] ${className}`}>{children}</div>;
}
