import { useState } from "react";
import { useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { saveSession } from "@/lib/session";

export default function Login() {
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const login = trpc.crm.login.useMutation({
    onSuccess: (data) => {
      saveSession(data);
      navigate("/", { replace: true });
    },
    onError: (e) => setError(e.message || "Login failed"),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    login.mutate({ loginId: loginId.trim(), password });
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <div className="font-mono2 text-[11px] tracking-[0.22em] text-[hsl(26,92%,50%)] uppercase">
            Rome Your Way · Nauti Amigo
          </div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Sales Command</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with your CRM login id and password.
          </p>
        </div>

        <form onSubmit={submit} className="panel p-6 space-y-4">
          <div>
            <label className="micro-label block mb-1.5">Login ID</label>
            <input
              className="w-full bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5 text-sm font-mono2 text-slate-900 outline-none focus:border-[hsl(26,92%,50%)] transition-colors"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="e.g. 1234567890"
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="micro-label block mb-1.5">Password</label>
            <input
              type="password"
              className="w-full bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5 text-sm font-mono2 text-slate-900 outline-none focus:border-[hsl(26,92%,50%)] transition-colors"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="•••••"
              autoComplete="current-password"
              required
            />
          </div>
          {error && (
            <div className="text-xs font-mono2 text-red-600 border-l-2 border-red-400 pl-3 py-1">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={login.isPending}
            className="w-full bg-[hsl(26,92%,50%)] text-white font-mono2 font-semibold text-sm tracking-[0.08em] uppercase rounded-md py-2.5 hover:bg-[hsl(26,92%,45%)] transition-colors disabled:opacity-50"
          >
            {login.isPending ? "Connecting…" : "Enter Dashboard"}
          </button>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Uses your existing romeyourway.work CRM account. Sales executives see their own
            numbers; management sees the full team.
          </p>
        </form>
      </div>
    </div>
  );
}
