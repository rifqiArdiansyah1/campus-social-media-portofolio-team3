"use client";

import React from "react";
import { Compass, GraduationCap, Users, UserCheck } from "lucide-react";

export type FeedScopeTab = "all" | "friends" | "recruiting" | "prodi";

export interface FeedScopeTabsProps {
  activeTab: FeedScopeTab;
  isStudent: boolean;
  hasJurusan: boolean;
  onChangeTab: (tab: FeedScopeTab) => void;
}

export function FeedScopeTabs({
  activeTab,
  isStudent,
  hasJurusan,
  onChangeTab,
}: FeedScopeTabsProps) {
  return (
    <div className="flex items-center gap-2 border-b border-border-subtle pb-1">
      <button
        type="button"
        onClick={() => onChangeTab("all")}
        className={`px-4 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all ${
          activeTab === "all"
            ? "bg-primary text-white shadow-sm"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
        }`}
      >
        <Compass className="w-3.5 h-3.5" />
        <span>Semua</span>
      </button>

      {hasJurusan && (
        <button
          type="button"
          onClick={() => onChangeTab("prodi")}
          className={`px-4 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all ${
            activeTab === "prodi"
              ? "bg-primary text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <GraduationCap className="w-3.5 h-3.5" />
          <span>Prodi Saya</span>
        </button>
      )}

      {isStudent && (
        <button
          type="button"
          onClick={() => onChangeTab("friends")}
          className={`px-4 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all ${
            activeTab === "friends"
              ? "bg-primary text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Teman</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onChangeTab("recruiting")}
        className={`px-4 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all ${
          activeTab === "recruiting"
            ? "bg-recruiting-coral text-white shadow-sm"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
        }`}
      >
        <UserCheck className="w-3.5 h-3.5" />
        <span>Rekrutmen Tim</span>
      </button>
    </div>
  );
}
