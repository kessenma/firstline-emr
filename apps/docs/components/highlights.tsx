import { Card, Cards } from "fumadocs-ui/components/card";
import { Mic, WifiOff } from "lucide-react";
import { CAPABILITIES_PATH, VOICE_PATH } from "@/lib/tags";

/** MDX: the two pages the welcome page points at first (Offline capabilities, Voice features). */
export function Highlights() {
  return (
    <Cards>
      <Card icon={<WifiOff />} title="Offline capabilities" href={CAPABILITIES_PATH}>
        What staff can do in the iPhone app without a connection, feature by feature.
      </Card>
      <Card icon={<Mic />} title="Voice features" href={VOICE_PATH}>
        Dictating notes, voice notes, calls and call transcripts, and which of them work offline.
      </Card>
    </Cards>
  );
}
