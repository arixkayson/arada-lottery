import { Suspense } from "react";
import LotteryPicker from "./lottery-picker";

export default function LotteryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
          <p className="rounded-3xl bg-white p-8 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
            ዕጣው በመጫን ላይ ነው... (Loading lottery...)
          </p>
        </main>
      }
    >
      {params.then(({ id }) => (
        <LotteryPicker lotteryId={id} />
      ))}
    </Suspense>
  );
}
