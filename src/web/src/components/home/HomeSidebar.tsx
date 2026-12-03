"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { FriendRequestWidget, FriendRequestItem } from "@/components/features/FriendRequestWidget";
import { MiniAiRecommendationWidget } from "@/components/dashboard/MiniAiRecommendationWidget";
import { MySkpiSummaryWidget } from "@/components/dashboard/MySkpiSummaryWidget";
import {
  DashboardSummaryResponse,
  StudentDashboardSummary,
} from "@/services/dashboardService";

export interface HomeSidebarProps {
  isStudent: boolean;
  isStaff: boolean;
  summary: DashboardSummaryResponse["summary"] | null | undefined;
  isSummaryLoading: boolean;
  friendRequests: FriendRequestItem[];
  isLoadingRequests: boolean;
  onAcceptFriend: (reqId: number) => void;
  onRejectFriend: (reqId: number) => void;
}

export function HomeSidebar({
  isStudent,
  isStaff,
  summary,
  isSummaryLoading,
  friendRequests,
  isLoadingRequests,
  onAcceptFriend,
  onRejectFriend,
}: HomeSidebarProps) {
  return (
    <aside className="space-y-5">
      {isStudent && (
        <>
          <FriendRequestWidget
            requests={friendRequests}
            onAccept={onAcceptFriend}
            onReject={onRejectFriend}
            isLoading={isLoadingRequests}
          />

          <MiniAiRecommendationWidget />

          {summary && summary.role === "mahasiswa" ? (
            <MySkpiSummaryWidget
              summary={summary as StudentDashboardSummary}
              isLoading={isSummaryLoading}
            />
          ) : null}
        </>
      )}

      {isStaff && (
        <div className="p-5 rounded-2xl border border-border-subtle bg-white shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <h2 className="text-xs font-bold text-slate-900 font-heading uppercase tracking-wider">
              Pintasan Staf & Verifikasi
            </h2>
          </div>
          <div className="space-y-2 pt-1 text-xs font-medium">
            <Link
              href="/moderation"
              className="flex items-center justify-between p-2.5 rounded-xl border border-border-subtle hover:bg-slate-50 hover:text-primary transition-all group"
            >
              <span>Pusat Moderasi Konten & Laporan</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
            </Link>
            <Link
              href="/portfolio/review"
              className="flex items-center justify-between p-2.5 rounded-xl border border-border-subtle hover:bg-slate-50 hover:text-primary transition-all group"
            >
              <span>Tinjauan Portofolio & SKPI</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
            </Link>
          </div>
        </div>
      )}

      <div className="p-5 rounded-2xl border border-border-subtle bg-white shadow-sm space-y-3">
        <h2 className="text-xs font-bold text-slate-900 font-heading uppercase tracking-wider">
          Tentang CampusFolio
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed font-body">
          Platform portofolio terintegrasi SKPI untuk mahasiswa dan program studi. Setiap karya dapat diverifikasi langsung oleh Kaprodi/Moderator.
        </p>
      </div>
    </aside>
  );
}
