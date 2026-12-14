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
  const isStartingRef = useRef(false);
  const isSettlingRef = useRef(false);
  const teardownPromiseRef = useRef<Promise<void> | null>(null);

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

    const stopSafely = (instance: Vapi) => {
      if (teardownPromiseRef.current) {
        return teardownPromiseRef.current;
      }

      isSettlingRef.current = true;
      const teardown = Promise.resolve(instance.stop())
        .catch(() => {})
        .finally(() => {
          teardownPromiseRef.current = null;
          isSettlingRef.current = false;
        });

      teardownPromiseRef.current = teardown;
      return teardown;
    };

    return () => {
      attemptIdRef.current += 1;
      void stopSafely(vapiInstance);
    }
  }, []);

  const startCall = () => {
    if (
      isConnected ||
      isConnecting ||
      isStartingRef.current ||
      isSettlingRef.current ||
      !vapi
    ) {
      return;
    }

    const attemptId = ++attemptIdRef.current;
    isStartingRef.current = true;
    setIsConnecting(true);

    // Only for testing the Vapi API, otherwise customers will provide their own Assistant IDs
    void vapi
      .start(process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID!)
      .then(async () => {
        if (attemptId !== attemptIdRef.current) {
          if (teardownPromiseRef.current) {
            await teardownPromiseRef.current;
          }
          await Promise.resolve(vapi.stop()).catch(() => {});
          if (attemptId === attemptIdRef.current) {
            setIsConnected(false);
            setIsConnecting(false);
            setIsSpeaking(false);
          }
        }
      })
      .finally(async () => {
        if (teardownPromiseRef.current) {
          await teardownPromiseRef.current;
        }
        isStartingRef.current = false;
      });
  }

  const endCall = () => {
    attemptIdRef.current += 1;
    setIsConnecting(false);
    if (vapi) {
      isSettlingRef.current = true;
      if (!teardownPromiseRef.current) {
        teardownPromiseRef.current = Promise.resolve(vapi.stop())
          .catch(() => {})
          .finally(() => {
            teardownPromiseRef.current = null;
            isSettlingRef.current = false;
          });
      }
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
