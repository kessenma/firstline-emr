// apps/web/components/patient-chart/telegram-messages/MessageInput.tsx
import React from 'react';
import { IconButton } from "@/components/ui/button";
import { Send, Image, Plus, Globe } from 'lucide-react';
import AudioRecorder from "./AudioRecorder";
import { AutoExpandingInput } from "@/components/ui/auto-expanding-input";
import { DemoSampleRow } from "@/components/demo/DemoSampleRow";

interface MessageInputProps {
    newMessage: string;
    setNewMessage: (message: string) => void;
    sendMessage: () => void;
    onTranslateAndSend?: () => void;
    sendImage: (file: File) => void;
    sendAudioMessage: (file: Blob, duration: number) => void;
    isLoading: boolean;
    telegramChatId: string;
}

export const MessageInput: React.FC<MessageInputProps> = ({
    newMessage,
    setNewMessage,
    sendMessage,
    onTranslateAndSend,
    sendImage,
    sendAudioMessage,
    isLoading,
    telegramChatId,
}) => {
    const [expanded, setExpanded] = React.useState(false);

    const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB limit for images

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files?.[0]) {
            const file = e.target.files[0];
            if (file.size > MAX_IMAGE_SIZE) {
                alert("File size exceeds the limit. Please upload a smaller file.");
                return;
            }
            sendImage(file);
        }
    };

    const handleRecordingComplete = (file: Blob, duration: number) => {
        sendAudioMessage(file, duration); // Pass the Blob and duration
    };

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
            }}
            className="flex flex-col w-full gap-2"
        >
            <div className="flex items-end gap-2">
                <AutoExpandingInput
                    placeholder="Type your message..."
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    minRows={1}
                    maxRows={5}
                    className="grow"
                />
                <div className="flex gap-2">
                    <IconButton
                        type="button"
                        intent="outline"
                        size="icon-lg"
                        shape="round"
                        label={expanded ? "Hide options" : "More options"}
                        aria-expanded={expanded}
                        onClick={() => setExpanded((prev) => !prev)}
                        icon={<Plus className={`transform ${expanded ? "rotate-45" : ""}`} />}
                    />

                    {expanded && (
                        <div className="flex gap-2 mt-2 transition-all duration-300">
                            <IconButton
                                type="button"
                                intent="outline"
                                size="icon-lg"
                                shape="round"
                                label="Upload image"
                                icon={<Image aria-hidden="true" />}
                                onClick={() => document.getElementById("image-upload")?.click()}
                            />

                            <input
                                id="image-upload"
                                type="file"
                                accept="image/*"
                                onChange={handleImageUpload}
                                className="hidden"
                            />
                            <AudioRecorder
                                chatId={telegramChatId}
                                isUploading={isLoading}
                                onRecordingComplete={(file: Blob, duration: number) => handleRecordingComplete(file, duration)}
                            />
                        </div>
                    )}

                    {onTranslateAndSend && (
                        <IconButton
                            type="button"
                            intent="outline"
                            size="icon-lg"
                            shape="round"
                            label="Translate to Arabic and send"
                            icon={<Globe />}
                            disabled={isLoading || newMessage.trim().length === 0}
                            onClick={(e) => {
                                e.preventDefault();
                                onTranslateAndSend();
                            }}
                        />
                    )}

                    <IconButton
                        intent="primary"
                        type="submit"
                        size="icon-lg"
                        shape="round"
                        label="Send"
                        icon={<Send />}
                        disabled={isLoading || newMessage.trim().length === 0}
                    />
                </div>
            </div>

            {/* Demo only (it renders nothing anywhere else): the made-up photo or
                voice note that ships with the app goes to the same two functions
                a picked file or a recording goes to, which keep it on the device. */}
            {expanded && (
                <DemoSampleRow
                    kinds={["photo", "voice"]}
                    disabled={isLoading}
                    onSample={(file, sample) => {
                        if (sample.kind === "photo") sendImage(file);
                        else sendAudioMessage(file, sample.durationSeconds ?? 0);
                    }}
                />
            )}
        </form>
    );
};
