export default function Loading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading lottery ticket selection"
      className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-5 sm:px-6 sm:py-7"
    >
      <div className="sr-only">ዕጣው በመጫን ላይ ነው... (Loading lottery...)</div>
      <section
        aria-hidden="true"
        className="animate-pulse rounded-3xl bg-[#064E3B] p-5 shadow-lg shadow-[#064E3B]/15 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="h-10 w-40 rounded-full bg-white/15" />
          <div className="h-8 w-24 rounded-full bg-[#DC2626]/80" />
        </div>
        <div className="mx-auto mt-6 h-9 w-2/3 rounded-xl bg-[#FACC15]/35" />
        <div className="my-5 border-t-2 border-dashed border-white/25" />
        <div className="flex justify-between gap-4">
          <div className="h-8 w-28 rounded-lg bg-white/15" />
          <div className="h-8 w-36 rounded-lg bg-white/15" />
        </div>
      </section>

      <section
        aria-hidden="true"
        className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6"
      >
        <div className="mb-5 h-7 w-48 animate-pulse rounded-lg bg-[#EBF1EE]" />
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10 sm:gap-2.5">
          {Array.from({ length: 30 }, (_, index) => (
            <div
              key={index}
              className="aspect-square animate-pulse rounded-xl bg-[#EBF1EE]"
            />
          ))}
        </div>
      </section>
    </main>
  );
}
