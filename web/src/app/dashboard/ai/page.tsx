'use client';

import React, { useState } from 'react';
import { Bot, Check, Send, ShieldCheck, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  reportingPeriod?: string;
  dataFreshness?: string;
  requiresConfirm?: boolean;
  actionLogId?: string;
  confirmedState?: 'confirmed' | 'cancelled';
}

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function TaskAiPage() {
  const { user } = useAuth();
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const promptsByRole: Record<string, string[]> = {
    SUPER_ADMIN: [
      'Give me today’s complete company report.',
      'Who is absent today?',
      'Which employees have overdue tasks?',
      'Compare employee performance this month.',
      'Show the sales team’s performance.',
      'Which customers need follow-up?',
      'Draft task Prepare Q1 AI7 Security Audit',
    ],
    HR_ADMIN: [
      'Give me today’s complete company report.',
      'Who is absent today?',
      'Which intern has not submitted a daily report?',
      'Compare employee performance this month.',
    ],
    TEAM_MANAGER: [
      'Show my team’s pending work.',
      'Which intern has not submitted a daily report?',
      'Generate today’s team summary.',
      'Show leads assigned to my team.',
      'Draft task Review telemetry test bench',
    ],
    EMPLOYEE: [
      'What are my pending tasks?',
      'What is my monthly performance?',
      'Which leads need follow-up?',
      'Summarize my daily work.',
      'Help me prepare today’s work plan.',
    ],
  };

  const quickPrompts = promptsByRole[user?.role.code || 'EMPLOYEE'] || promptsByRole.EMPLOYEE;

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res = await apiFetch<any>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed, conversationId }),
      });
      setConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          reportingPeriod: res.reportingPeriod,
          dataFreshness: res.dataFreshness,
          requiresConfirm: res.requiresConfirm,
          actionLogId: res.actionLogId,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Error: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (actionLogId: string, confirm: boolean, idx: number) => {
    const res = await apiFetch<any>('/ai/confirm', {
      method: 'POST',
      body: JSON.stringify({ actionLogId, confirm }),
    });
    setMessages((prev) =>
      prev.map((m, i) =>
        i === idx
          ? {
              ...m,
              requiresConfirm: false,
              confirmedState: confirm ? 'confirmed' : 'cancelled',
              content:
                m.content +
                `\n\n**Action ${confirm ? 'Confirmed & Executed' : 'Cancelled'}:** ${
                  res.executed ? `Created ${res.result?.code || 'record'}` : res.message
                }`,
            }
          : m,
      ),
    );
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-4xl flex-col space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-navy-900 dark:text-white">
            <Bot className="h-5 w-5 text-blue-600" /> TASK AI Assistant
          </h2>
          <p className="flex items-center gap-1 text-xs text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-green-600" />
            RBAC-scoped live database intelligence • Role: {user?.role.name}
          </p>
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((p) => (
          <button
            key={p}
            onClick={() => sendMessage(p)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-navy-900 dark:text-slate-300"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Chat Area */}
      <div className="card flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center text-center text-xs text-slate-400">
            Ask TASK AI anything about your authorized AI7 operations, tasks, attendance, reports, performance, or Sales CRM.
          </div>
        )}

        {messages.map((m, idx) => (
          <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-navy-900 text-white dark:bg-blue-600'
                  : 'bg-slate-100 text-slate-900 dark:bg-navy-800 dark:text-slate-100'
              }`}
            >
              <div>{renderFormattedText(m.content)}</div>
              {m.role === 'assistant' && m.reportingPeriod && (
                <div className="mt-2 border-t border-slate-200/70 pt-1.5 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  Period: {m.reportingPeriod} • Freshness: {m.dataFreshness}
                </div>
              )}
              {m.requiresConfirm && m.actionLogId && (
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => handleConfirm(m.actionLogId!, true, idx)}
                    className="btn-primary text-xs py-1 px-3 bg-green-600 hover:bg-green-700"
                  >
                    <Check className="h-3.5 w-3.5" /> Confirm & Execute
                  </button>
                  <button
                    onClick={() => handleConfirm(m.actionLogId!, false, idx)}
                    className="btn-secondary text-xs py-1 px-3"
                  >
                    <X className="h-3.5 w-3.5" /> Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && <div className="text-xs text-slate-400">TASK AI is querying authorized database records...</div>}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask TASK AI a question..."
          className="input-field flex-1"
        />
        <button type="submit" disabled={loading} className="btn-primary">
          <Send className="h-4 w-4" /> Ask
        </button>
      </form>
    </div>
  );
}
