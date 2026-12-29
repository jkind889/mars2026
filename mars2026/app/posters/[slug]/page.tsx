import { WallPage } from "@/components/wall/wall-page";

export default function PosterPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return <WallPage params={params} />;
}
