import Vapi from "@vapi-ai/web";
import { useEffect, useRef, useState } from "react";

interface TranscriptMessage {
  role: "user" | "assistant";
  text: string;
};

export const useVapi = () => {
  const [vapi, setVapi] = useState<Vapi | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const attemptIdRef = useRef(0);
  const isSettlingRef = useRef(false);

  useEffect(() => {
    // Only for testing the Vapi API, otherwise customers will provide their own API keys
    const vapiInstance = new Vapi(process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY!);
    setVapi(vapiInstance);

    vapiInstance.on("call-start", () => {
      setIsConnected(true);
      setIsConnecting(false);
      setTranscript([]);
    });

    vapiInstance.on("call-end", () => {
      setIsConnected(false);
      setIsConnecting(false);
      setIsSpeaking(false);
    });

    vapiInstance.on("speech-start", () => {
      setIsSpeaking(true);
    });

    vapiInstance.on("speech-end", () => {
      setIsSpeaking(false);
    });

    vapiInstance.on("error", (error) => {
      console.log(error, "VAPI_ERROR");
      setIsConnecting(false);
    });

    vapiInstance.on("message", (message) => {
      if (message.type === "transcript" && message.transcriptType === "final") {
        setTranscript((prev) => [
          ...prev,
          {
            role: message.role === "user" ? "user" : "assistant",
            text: message.transcript,
          }
        ]);
      }
    });

    return () => {
      attemptIdRef.current += 1;
      vapiInstance?.stop();
    }
  }, []);

  const startCall = () => {
    if (isConnected || isConnecting || isSettlingRef.current || !vapi) {
      return;
    }

    const attemptId = ++attemptIdRef.current;
    isSettlingRef.current = true;
    setIsConnecting(true);

    // Only for testing the Vapi API, otherwise customers will provide their own Assistant IDs
    void vapi
      .start(process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID!)
      .then(() => {
        if (attemptId !== attemptIdRef.current) {
          vapi.stop();
          setIsConnected(false);
          setIsConnecting(false);
          setIsSpeaking(false);
        }
      })
      .finally(() => {
        if (attemptId === attemptIdRef.current) {
          isSettlingRef.current = false;
        }
      });
  }

  const endCall = () => {
    attemptIdRef.current += 1;
    isSettlingRef.current = false;
    setIsConnecting(false);
    if (vapi) {
      vapi.stop();
    }
  };

  return {
    isSpeaking,
    isConnecting,
    isConnected,
    transcript,
    startCall,
    endCall,
  }
};
