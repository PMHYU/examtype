export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-6" aria-busy="true">
      <div className="h-8 w-56 rounded bg-slate-200" />
      <div className="h-28 rounded-lg bg-slate-200" />
      <div className="flex flex-col gap-2">
        <div className="h-10 rounded bg-slate-200" />
        <div className="h-10 rounded bg-slate-200" />
        <div className="h-10 rounded bg-slate-200" />
      </div>
    </div>
  );
}
