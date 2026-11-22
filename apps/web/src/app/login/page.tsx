'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [account, setAccount] = useState('admin@demo.local');
  const [password, setPassword] = useState('DemoPass123!');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(account, password);
      router.push('/dashboard');
    } catch (err) {
      setError((err as Error).message || '登录失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-white to-indigo-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">mengine-rental</h1>
            <p className="text-xs text-slate-500">Clean-Room 多租户公寓运营管理平台</p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">账号 / 手机号</label>
            <input
              type="text"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">密码</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {submitting ? '正在校验与加载租户 RLS 上下文...' : '登录工作台'}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Clean-Room 示范账号一键切换（零真实 PII）
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => {
                setAccount('admin@demo.local');
                setPassword('DemoPass123!');
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:bg-indigo-50 hover:border-indigo-200"
            >
              <div className="font-semibold text-slate-800">admin@demo.local (多企业超管)</div>
              <div className="text-slate-500">隶属「华东」与「华南」两家独立企业，可体验跨企业无缝切换</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setAccount('agent@demo.local');
                setPassword('DemoPass123!');
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:bg-indigo-50 hover:border-indigo-200"
            >
              <div className="font-semibold text-slate-800">agent@demo.local (受限门店管家)</div>
              <div className="text-slate-500">验证 16 维房态可见范围裁剪与服务端底价/手机号物理脱敏</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
