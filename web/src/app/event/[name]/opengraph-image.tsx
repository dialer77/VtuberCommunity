import { safeDecode } from "@/components/topic-view";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og/card";
import { topicCard } from "@/lib/og/topic-card";

export const alt = "버모아 사건·밈 키리누키 공유 카드";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return topicCard("event", safeDecode(name));
}
