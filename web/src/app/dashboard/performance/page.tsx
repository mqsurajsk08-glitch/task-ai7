'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, Settings2, Star } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { useAuth } from '@/lib/auth-context';

export default function PerformancePage() {
  const { user } = useAuth();
  const [myPerf, setMyPerf] = useState<any>(() => readCache('perf_me'));
  const [teamPerf, setTeamPerf] = useState<any>(() => readCache('perf_team'));
  const [configs, setConfigs] = useState<any[]>(() => readCache('perf_configs') || []);
  const [reviewTarget, setReviewTarget] = useState<any>(null);
  const [reviewForm, setReviewForm] = useState({
    managerRating: 85,
    businessContributionScore: 80,
    targetProgress: 85,
    qualityFeedback: '',
    managerComments: '',
  });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const ws = await apiFetch<any>('/performance/workspace');
      setMyPerf(ws.me);
      setTeamPerf(ws.team);
      setConfigs(ws.configurations || []);
      writeCache('perf_me', ws.me);
      writeCache('perf_team', ws.team);
      writeCache('perf_configs', ws.configurations || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const canEvaluate = ['SUPER_ADMIN', 'HR_ADMIN', 'TEAM_MANAGER'].includes(user?.role.code || '');

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    await apiFetch('/performance/reviews', {
      method: 'POST',
      body: JSON.stringify({
        userId: reviewTarget.user.id,
        periodKey: teamPerf.periodKey,
        ...reviewForm,
      }),
    });
    setReviewTarget(null);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Performance & Productivity Analytics</h2>
        <p className="text-xs text-slate-500">Weighted scoring across tasks (30%), attendance (15%), reporting (10%), targets (20%), manager review (15%), business (10%).</p>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {myPerf && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
          <div className="card p-4">
            <span className="text-xs text-slate-500">My Daily Score</span>
            <p className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">{myPerf.daily.totalScore}</p>
          </div>
          <div className="card p-4">
            <span className="text-xs text-slate-500">My Weekly Score</span>
            <p className="mt-1 text-2xl font-bold text-blue-600">{myPerf.weekly.totalScore}</p>
          </div>
          <div className="card p-4">
            <span className="text-xs text-slate-500">My Monthly Score</span>
            <p className="mt-1 text-2xl font-bold text-green-600">{myPerf.monthly.totalScore}</p>
          </div>
          <div className="card p-4">
            <span className="text-xs text-slate-500">Attendance %</span>
            <p className="mt-1 text-2xl font-bold">{myPerf.monthly.attendancePercentage}%</p>
          </div>
          <div className="card p-4">
            <span className="text-xs text-slate-500">Task Completion</span>
            <p className="mt-1 text-2xl font-bold">{myPerf.monthly.taskCompletionRate}%</p>
          </div>
        </div>
      )}

      {teamPerf && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-blue-600" />
              <h3 className="text-sm font-bold">Performance Leaderboard ({teamPerf.periodKey})</h3>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              Avg Score: {teamPerf.averageCompanyOrTeamScore}/100
            </span>
          </div>
          {/* Mobile Leaderboard Cards */}
          <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
            {teamPerf.employees.map((row: any) => (
              <div key={row.user.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold">
                      {row.user.profile ? `${row.user.profile.firstName} ${row.user.profile.lastName}` : row.user.email}
                    </div>
                    <div className="text-xs text-slate-500">{row.user.profile?.designation}</div>
                  </div>
                  <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    {row.score.totalScore}/100
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px] dark:bg-navy-800/70">
                  <div>Tasks: <b>{row.score.taskCompletionScore}</b></div>
                  <div>Attendance: <b>{row.score.attendanceScore}</b></div>
                  <div>Reports: <b>{row.score.dailyReportingScore}</b></div>
                  <div>Manager: <b>{row.score.managerEvaluationScore}</b></div>
                </div>
                {canEvaluate && row.user.id !== user?.id && (
                  <button
                    type="button"
                    onClick={() => setReviewTarget(row)}
                    className="btn-secondary min-h-[38px] w-full text-xs font-semibold text-blue-600"
                  >
                    <Star className="h-3.5 w-3.5" /> Evaluate
                  </button>
                )}
              </div>
            ))}
          </div>
          {/* Desktop Leaderboard Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-navy-800">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Tasks</th>
                <th className="px-4 py-3">Attendance</th>
                <th className="px-4 py-3">Reports</th>
                <th className="px-4 py-3">Manager</th>
                <th className="px-4 py-3">Total Score</th>
                {canEvaluate && <th className="px-4 py-3 text-right">Evaluate</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {teamPerf.employees.map((row: any) => (
                <tr key={row.user.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold">
                      {row.user.profile ? `${row.user.profile.firstName} ${row.user.profile.lastName}` : row.user.email}
                    </div>
                    <div className="text-xs text-slate-500">{row.user.profile?.designation}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{row.score.taskCompletionScore}</td>
                  <td className="px-4 py-3 text-xs">{row.score.attendanceScore}</td>
                  <td className="px-4 py-3 text-xs">{row.score.dailyReportingScore}</td>
                  <td className="px-4 py-3 text-xs">{row.score.managerEvaluationScore}</td>
                  <td className="px-4 py-3 font-bold text-blue-600">{row.score.totalScore}/100</td>
                  {canEvaluate && (
                    <td className="px-4 py-3 text-right">
                      {row.user.id !== user?.id && (
                        <button
                          onClick={() => setReviewTarget(row)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                        >
                          <Star className="h-3.5 w-3.5" /> Evaluate
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Scoring Weight Models */}
      <div className="card p-5 space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold"><Settings2 className="h-4 w-4 text-blue-600" /> Configured Scoring Models</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {configs.map((c) => (
            <div key={c.id} className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
              <div className="font-bold text-sm">{c.name} {c.isDefault ? '(Default)' : ''}</div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-slate-500">
                <span>Tasks: {c.taskCompletionWeight}%</span>
                <span>Attendance: {c.attendanceWeight}%</span>
                <span>Reports: {c.dailyReportingWeight}%</span>
                <span>Targets: {c.productivityTargetsWeight}%</span>
                <span>Manager: {c.managerEvaluationWeight}%</span>
                <span>Business: {c.businessContributionWeight}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={submitReview} className="card w-full max-w-md space-y-3 p-6">
            <h3 className="text-lg font-bold">
              Evaluate {reviewTarget.user.profile?.firstName} {reviewTarget.user.profile?.lastName}
            </h3>
            <div>
              <label className="text-xs font-semibold">Manager Rating (0–100)</label>
              <input type="number" min={0} max={100} className="input-field" value={reviewForm.managerRating} onChange={(e) => setReviewForm({ ...reviewForm, managerRating: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs font-semibold">Target Progress (0–100)</label>
              <input type="number" min={0} max={100} className="input-field" value={reviewForm.targetProgress} onChange={(e) => setReviewForm({ ...reviewForm, targetProgress: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs font-semibold">Business Contribution (0–100)</label>
              <input type="number" min={0} max={100} className="input-field" value={reviewForm.businessContributionScore} onChange={(e) => setReviewForm({ ...reviewForm, businessContributionScore: Number(e.target.value) })} />
            </div>
            <textarea placeholder="Quality feedback" className="input-field" value={reviewForm.qualityFeedback} onChange={(e) => setReviewForm({ ...reviewForm, qualityFeedback: e.target.value })} />
            <textarea placeholder="Manager comments" className="input-field" value={reviewForm.managerComments} onChange={(e) => setReviewForm({ ...reviewForm, managerComments: e.target.value })} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewTarget(null)} className="btn-secondary">Cancel</button>
              <button type="submit" className="btn-primary">Save Evaluation</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
