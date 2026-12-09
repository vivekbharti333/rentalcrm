import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { saveSession } from "@/lib/session";

export default function Handoff() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const exchange = trpc.crm.exchange.useMutation({
    onSuccess: (data) => {
      saveSession(data);
      navigate("/", { replace: true });
    },
    onError: (e) => setError(e.message || "Handoff failed"),
  });

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = params.get("code");
    if (!code) {
      setError("Missing handoff code — open the dashboard from the CRM menu.");
      return;
    }
    exchange.mutate({ code });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="panel w-full max-w-sm p-8 text-center">
        {error ? (
          <>
            <div className="text-sm text-red-600">{error}</div>
            <Link
              to="/login"
              className="mt-5 inline-block rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white hover:brightness-95"
            >
              Sign in manually
            </Link>
          </>
        ) : (
          <>
            <span className="live-dot mx-auto" />
            <div className="mt-4 text-sm font-medium text-slate-700">Connecting your CRM session…</div>
            <div className="mt-1 text-xs text-slate-400">One moment.</div>
          </>
        )}
      </div>
    </div>
  );
}
