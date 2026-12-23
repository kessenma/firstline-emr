// apps/web/app/messages/[id]/page.tsx
import {ChatThreadView} from "@/components/messages/ChatThreadView";
import { useGlobalContext } from "@/components/globalContext/GlobalContext";
import { requestI18n } from "@/lib/i18n/server";
export default async function ChatPage(props: { params: Promise<{ id: string }> }) {
    await requestI18n(); // the page's text waits for the request's language
    const { id } = await props.params;

    if (!id) {
        return <div>Error: Chat ID not found</div>;
    }

    return (
        <div className="mt-24">
            <ChatThreadView id={decodeURIComponent(id)}/>
        </div>
    );
}
