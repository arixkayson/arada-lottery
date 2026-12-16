const features = [
  {
    number: "01",
    title: "Bring your people together",
    description:
      "Create a pool for the people you trust and give everyone a clear place to take part.",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        className="size-6"
      >
        <path
          d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-7.87a4 4 0 0 1 0 7.75"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.7"
        />
      </svg>
    ),
  },
  {
    number: "02",
    title: "Keep every detail clear",
    description:
      "See contributions, updates, and next steps together, so your group always knows where things stand.",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        className="size-6"
      >
        <path
          d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    ),
  },
  {
    number: "03",
    title: "Make progress, together",
    description:
      "Turn a shared plan into steady progress, with a simple experience that keeps your goals in reach.",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        className="size-6"
      >
        <path
          d="M3 17 9 11l4 4 8-8M15 7h6v6"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    ),
  },
];

export default function Home() {
  return (
    <main className="overflow-hidden">
      <header className="relative z-10">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-10"
        >
          <a
            href="#home"
            className="flex items-center gap-3"
            aria-label="Etaye home"
          >
            <span className="flex size-11 items-center justify-center rounded-2xl bg-[#153d36] text-lg font-bold text-[#d3f27a]">
              እ
            </span>
            <span className="leading-tight">
              <span className="block text-lg font-semibold tracking-tight text-[#183b35]">
                እጣየ
              </span>
              <span className="block text-[10px] font-medium tracking-[0.2em] text-[#7b8982] uppercase">
                ETAYE
              </span>
            </span>
          </a>

          <div className="hidden items-center gap-9 text-sm font-medium text-[#52645e] sm:flex">
            <a className="transition-colors hover:text-[#173f37]" href="#features">
              How it works
            </a>
            <a className="transition-colors hover:text-[#173f37]" href="#about">
              About
            </a>
          </div>

          <a
            href="#get-started"
            className="rounded-full border border-[#dce4df] px-5 py-2.5 text-sm font-semibold text-[#183b35] transition-colors hover:border-[#183b35] hover:bg-[#183b35] hover:text-white"
          >
            Login
          </a>
        </nav>
      </header>

      <section
        id="home"
        className="mx-auto grid max-w-7xl gap-12 px-5 pb-20 pt-6 sm:px-8 sm:pb-24 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:px-10 lg:pb-28 lg:pt-10"
      >
        <div className="relative z-10 max-w-2xl py-8 lg:py-12">
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#e4eadf] bg-white/80 px-3.5 py-2 text-xs font-semibold tracking-wide text-[#466255]">
            <span className="size-2 rounded-full bg-[#9cbd56]" />
            A little more possible, together
          </p>
          <h1 className="max-w-xl text-5xl leading-[1.08] font-semibold tracking-[-0.055em] text-[#183b35] sm:text-6xl lg:text-7xl">
            Big plans are better{" "}
            <span className="font-serif font-normal italic text-[#799748]">
              together.
            </span>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-[#65736d] sm:text-lg sm:leading-8">
            Make a plan with your people, keep track of every step, and bring
            your shared goals a little closer with እጣየ.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a
              href="#get-started"
              className="inline-flex min-h-13 items-center justify-center gap-3 rounded-full bg-[#183b35] px-6 py-3.5 text-sm font-semibold text-white transition-transform hover:-translate-y-0.5 hover:bg-[#245247]"
            >
              Start your pool
              <span aria-hidden="true" className="text-lg leading-none">
                ↗
              </span>
            </a>
            <a
              href="#features"
              className="inline-flex min-h-13 items-center justify-center rounded-full px-6 py-3.5 text-sm font-semibold text-[#36554a] transition-colors hover:bg-[#eaf0e7]"
            >
              See how it works
            </a>
          </div>
          <div className="mt-10 flex items-center gap-3">
            <div className="flex -space-x-2">
              <span className="flex size-8 items-center justify-center rounded-full border-2 border-[#f7f8f4] bg-[#d6a57b] text-[10px] font-semibold text-white">
                A
              </span>
              <span className="flex size-8 items-center justify-center rounded-full border-2 border-[#f7f8f4] bg-[#829b7e] text-[10px] font-semibold text-white">
                M
              </span>
              <span className="flex size-8 items-center justify-center rounded-full border-2 border-[#f7f8f4] bg-[#bd8777] text-[10px] font-semibold text-white">
                S
              </span>
            </div>
            <p className="text-xs text-[#748079]">
              Good things grow better together
            </p>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <div className="absolute -right-10 -top-10 size-40 rounded-full bg-[#e6edc9] blur-3xl sm:size-56" />
          <div className="absolute -bottom-12 -left-10 size-48 rounded-full bg-[#dcebe3] blur-3xl" />
          <div className="relative overflow-hidden rounded-[2rem] bg-[#153d36] px-6 py-7 text-white shadow-[0_32px_80px_-36px_rgba(24,59,53,0.65)] sm:px-9 sm:py-9">
            <div className="absolute -right-24 -top-32 size-80 rounded-full border border-white/10" />
            <div className="absolute -right-12 -top-20 size-56 rounded-full border border-white/10" />
            <div className="relative flex items-center justify-between">
              <div>
                <p className="text-xs font-medium tracking-wide text-white/60">
                  YOUR CIRCLE
                </p>
                <p className="mt-1 text-lg font-semibold">Weekend getaway</p>
              </div>
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-[#d3f27a]">
                On track
              </span>
            </div>

            <div className="relative mt-9 rounded-2xl border border-white/10 bg-white/[0.07] p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-white/60">Shared goal</p>
                  <p className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                    $2,450
                  </p>
                </div>
                <span className="flex size-11 items-center justify-center rounded-full bg-[#d3f27a] text-[#183b35]">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    className="size-5"
                  >
                    <path
                      d="M12 3v18m5-13H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.8"
                    />
                  </svg>
                </span>
              </div>
              <div className="mt-6 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full w-[68%] rounded-full bg-[#d3f27a]" />
              </div>
              <div className="mt-2 flex justify-between text-xs text-white/55">
                <span>68% of goal</span>
                <span>$3,600 target</span>
              </div>
            </div>

            <div className="relative mt-5 flex items-center justify-between rounded-2xl bg-[#dce8d2] p-4 text-[#183b35]">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-white text-sm font-semibold">
                  L
                </span>
                <span>
                  <span className="block text-sm font-semibold">Liya added</span>
                  <span className="block text-xs text-[#738178]">
                    This week
                  </span>
                </span>
              </div>
              <span className="text-sm font-semibold">+$150</span>
            </div>

            <div className="relative mt-6 flex items-center justify-between">
              <div className="flex -space-x-2">
                {["A", "M", "L", "T"].map((initial, index) => (
                  <span
                    key={initial}
                    className={`flex size-8 items-center justify-center rounded-full border-2 border-[#153d36] text-[10px] font-semibold text-[#183b35] ${
                      ["bg-[#e5b997]", "bg-[#c6d590]", "bg-[#f1d78f]", "bg-[#d6b7d8]"][
                        index
                      ]
                    }`}
                  >
                    {initial}
                  </span>
                ))}
              </div>
              <p className="text-xs text-white/60">4 friends in this pool</p>
            </div>
          </div>
          <p className="relative mt-4 text-center text-xs tracking-wide text-[#839087]">
            A clearer view of what you can do together.
          </p>
        </div>
      </section>

      <section id="features" className="bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold tracking-[0.18em] text-[#799748] uppercase">
              Made for your circle
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-[#183b35] sm:text-4xl">
              One simple place to move forward.
            </h2>
            <p className="mt-4 text-base leading-7 text-[#748079]">
              Less keeping up with details. More time focused on the goals
              you share.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {features.map((feature) => (
              <article
                key={feature.number}
                className="group rounded-3xl border border-[#e9ede7] bg-[#fbfcfa] p-6 transition-all hover:-translate-y-1 hover:border-[#d7e1ce] hover:shadow-[0_20px_50px_-36px_rgba(24,59,53,0.35)] sm:p-8"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-[#edf2e7] text-[#537044] transition-colors group-hover:bg-[#dce8d2]">
                    {feature.icon}
                  </span>
                  <span className="text-xs font-medium tracking-widest text-[#a6afa7]">
                    {feature.number}
                  </span>
                </div>
                <h3 className="mt-8 text-lg font-semibold tracking-tight text-[#183b35]">
                  {feature.title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-[#748079]">
                  {feature.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="about" className="bg-[#f3f5ef] px-5 py-16 sm:px-8 sm:py-20">
        <div
          id="get-started"
          className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 rounded-[2rem] bg-[#e8eddd] px-7 py-9 sm:px-10 md:flex-row md:items-center lg:px-14 lg:py-11"
        >
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-[#799748] uppercase">
              Your next chapter starts here
            </p>
            <h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-[-0.04em] text-[#183b35] sm:text-4xl">
              What could you do together?
            </h2>
          </div>
          <a
            href="mailto:hello@etaye.app"
            className="inline-flex shrink-0 items-center justify-center gap-3 rounded-full bg-[#183b35] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#245247]"
          >
            Get in touch
            <span aria-hidden="true" className="text-lg leading-none">
              ↗
            </span>
          </a>
        </div>
      </section>

      <footer className="bg-[#f3f5ef]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 border-t border-[#e2e7de] px-5 py-7 text-xs text-[#7c8981] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
          <a href="#home" className="font-semibold text-[#385448]">
            እጣየ <span className="font-normal text-[#8b978e]">· etaye</span>
          </a>
          <p>Growing good things, together.</p>
          <p>© Etaye</p>
        </div>
      </footer>
    </main>
  );
}
