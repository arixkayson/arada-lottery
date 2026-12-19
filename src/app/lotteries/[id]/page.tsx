import LotteryPicker from "./lottery-picker";

export default async function LotteryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <LotteryPicker lotteryId={id} />;
}
