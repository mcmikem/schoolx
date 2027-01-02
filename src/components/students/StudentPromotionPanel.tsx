"use client";

import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import MaterialIcon from "@/components/MaterialIcon";
import YearPromotion from "@/components/promotion/YearPromotion";
import { Button } from "@/components/ui";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { TableSkeleton } from "@/components/ui/Skeleton";
import type { StudentAction, StudentActionMap } from "@/hooks/useStudentPromotion";

interface ClassData {
  id: string;
  name: string;
  level: string;
}

interface PromotionStudent {
  id: string;
  first_name: string;
  last_name: string;
  gender: string;
  repeating?: boolean;
}

interface StudentPromotionPanelProps {
  lowBandwidthMode?: boolean;
  canPromoteSchool: boolean;
  onPromoted: () => void;
  selectedStudents: Set<string>;
  actionCounts: { promote: number; repeat: number; demote: number };
  promotionClasses: ClassData[];
  fromClass: string;
  setFromClass: (value: string) => void;
  toClass: string;
  setToClass: (value: string) => void;
  processPromotions: () => void;
  promoting: boolean;
  getNextClassOptions: () => ClassData[];
  getPrevClassOptions: () => ClassData[];
  toggleAll: () => void;
  promotionStudents: PromotionStudent[];
  promotionLoading: boolean;
  toggleStudent: (id: string) => void;
  studentActions: StudentActionMap;
  setAction: (studentId: string, action: StudentAction) => void;
  promotionHistory: any[];
  showDemoteModal: string | null;
  setShowDemoteModal: (value: string | null) => void;
  demoteClass: string;
  setDemoteClass: (value: string) => void;
  demoteReason: string;
  setDemoteReason: (value: string) => void;
  confirmDemote: () => void;
}

export default function StudentPromotionPanel({
  lowBandwidthMode = false,
  canPromoteSchool,
  onPromoted,
  selectedStudents,
  actionCounts,
  promotionClasses,
  fromClass,
  setFromClass,
  toClass,
  setToClass,
  processPromotions,
  promoting,
  getNextClassOptions,
  getPrevClassOptions,
  toggleAll,
  promotionStudents,
  promotionLoading,
  toggleStudent,
  studentActions,
  setAction,
  promotionHistory,
  showDemoteModal,
  setShowDemoteModal,
  demoteClass,
  setDemoteClass,
  demoteReason,
  setDemoteReason,
  confirmDemote,
}: StudentPromotionPanelProps) {
  const [autoOpen, setAutoOpen] = useState(false);

  return (
    <>
      {lowBandwidthMode && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Data saver mode is active. Student action controls are condensed for faster loading.
        </div>
      )}

      {canPromoteSchool && (
        <div className="mb-6">
          <Button
            onClick={() => setAutoOpen((open) => !open)}
            aria-expanded={autoOpen}
            className="bg-teal-600 hover:bg-teal-700 text-white"
          >
            <MaterialIcon icon="auto_fix_high" style={{ fontSize: 18 }} />
            {autoOpen ? "Close auto-promotion" : "Auto-Promote All Students"}
          </Button>
          {autoOpen && (
            <Card className="mt-4">
              <CardBody>
                <YearPromotion onDone={onPromoted} />
              </CardBody>
            </Card>
          )}
        </div>
      )}

      {selectedStudents.size > 0 && (
        <div className="flex gap-2 mb-4 flex-wrap">
          {actionCounts.promote > 0 && (
            <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-green-100 text-green-800">
              {actionCounts.promote} to promote
            </span>
          )}
          {actionCounts.repeat > 0 && (
            <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800">
              {actionCounts.repeat} repeating
            </span>
          )}
          {actionCounts.demote > 0 && (
            <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-red-100 text-red-800">
              {actionCounts.demote} to demote
            </span>
          )}
        </div>
      )}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Select Students</CardTitle>
        </CardHeader>
        <CardBody>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label className="block text-sm font-medium mb-1 text-[var(--on-surface)]">From Class</label>
              {promotionClasses.length === 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-sm text-amber-800">
                  No classes available
                </div>
              ) : (
                <select
                  aria-label="From class"
                  value={fromClass}
                  onChange={(e) => setFromClass(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                >
                  <option value="">Select class...</option>
                  {promotionClasses.map((classItem) => (
                    <option key={classItem.id} value={classItem.id}>
                      {classItem.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-[var(--on-surface)]">Promote To Class</label>
              {promotionClasses.length === 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-sm text-amber-800">
                  No classes available
                </div>
              ) : (
                <select
                  aria-label="Promote to class"
                  value={toClass}
                  onChange={(e) => setToClass(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                >
                  <option value="">Select target class...</option>
                  {getNextClassOptions().map((classItem) => (
                    <option key={classItem.id} value={classItem.id}>
                      {classItem.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-[var(--on-surface)]">&nbsp;</label>
              <Button
                onClick={processPromotions}
                disabled={promoting || selectedStudents.size === 0}
                loading={promoting}
                className="w-full"
              >
                <MaterialIcon icon="upgrade" style={{ fontSize: 18 }} />
                {promoting ? "Processing..." : `Process ${selectedStudents.size} Students`}
              </Button>
            </div>
          </div>

          {fromClass && (
            <div className="mt-4">
              <div className="flex items-center justify-between mb-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedStudents.size === promotionStudents.length && promotionStudents.length > 0}
                    onChange={toggleAll}
                    className="w-4 h-4"
                  />
                  <span className="text-sm font-medium">Select All ({promotionStudents.length} students)</span>
                </label>
                <span className="text-sm text-[var(--t3)]">{selectedStudents.size} selected</span>
              </div>

              {promotionLoading ? (
                <TableSkeleton rows={5} />
              ) : (
                <div className="table-wrapper">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th style={{ width: 40 }}>#</th>
                        <th>Name</th>
                        {!lowBandwidthMode && <th>Gender</th>}
                        <th>Current Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {promotionStudents.map((student) => {
                        const action = studentActions[student.id]?.action || "promote";
                        return (
                          <tr key={student.id}>
                            <td>
                              <input
                                aria-label="Select student"
                                type="checkbox"
                                checked={selectedStudents.has(student.id)}
                                onChange={() => toggleStudent(student.id)}
                                className="w-4 h-4"
                              />
                            </td>
                            <td className="font-medium text-sm">
                              {student.first_name} {student.last_name}
                            </td>
                            {!lowBandwidthMode && <td className="text-sm">{student.gender}</td>}
                            <td>
                              <span
                                className={`px-2.5 py-1 rounded-full text-xs font-semibold ${student.repeating ? "bg-yellow-100 text-yellow-800" : "bg-green-100 text-green-800"}`}
                              >
                                {student.repeating ? "Repeating" : "Active"}
                              </span>
                            </td>
                            <td>
                              <div className="flex gap-1 flex-wrap">
                                <button
                                  onClick={() => setAction(student.id, "promote")}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${action === "promote" ? "bg-green-100 border-green-300 text-green-800" : "bg-[var(--surface)] border-[var(--border)] text-[var(--t3)] hover:border-[var(--border2)]"}`}
                                >
                                  Promote
                                </button>
                                <button
                                  onClick={() => setAction(student.id, "repeat")}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${action === "repeat" ? "bg-yellow-100 border-yellow-300 text-yellow-800" : "bg-[var(--surface)] border-[var(--border)] text-[var(--t3)] hover:border-[var(--border2)]"}`}
                                >
                                  Repeat
                                </button>
                                <button
                                  onClick={() => setAction(student.id, "demote")}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${action === "demote" ? "bg-red-100 border-red-300 text-red-800" : "bg-[var(--surface)] border-[var(--border)] text-[var(--t3)] hover:border-[var(--border2)]"}`}
                                >
                                  Demote
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {promotionStudents.length === 0 && (
                        <tr>
                          <td colSpan={lowBandwidthMode ? 4 : 5}>
                            <EmptyState
                              icon="group"
                              title="No active students in this class"
                              description="Select a class with active students to proceed"
                            />
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Promotion History</CardTitle>
        </CardHeader>
        <CardBody>
          {promotionHistory.length === 0 ? (
            <EmptyState
              icon="history"
              title="No promotion history"
              description="Promotions will appear here once processed"
            />
          ) : (
            <div className="table-wrapper">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Student</th>
                    <th>From</th>
                    <th>To</th>
                    <th>Type</th>
                    <th>By</th>
                  </tr>
                </thead>
                <tbody>
                  {promotionHistory.map((entry, index) => (
                    <tr key={index}>
                      <td className="text-sm">{new Date(entry.promoted_at).toLocaleDateString()}</td>
                      <td className="text-sm">
                        {entry.students ? `${entry.students.first_name} ${entry.students.last_name}` : "Removed pupil"}
                      </td>
                      <td className="text-sm">{entry.from_classes?.name}</td>
                      <td className="text-sm">{entry.to_classes?.name}</td>
                      <td>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${entry.promotion_type === "repeating" ? "bg-yellow-100 text-yellow-800" : entry.promotion_type === "demoted" ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}
                        >
                          {entry.promotion_type || "promoted"}
                        </span>
                      </td>
                      <td className="text-sm">{entry.users?.full_name || "System"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {showDemoteModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-start sm:items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowDemoteModal(null)}
        >
          <div
            className="bg-[var(--surface)] rounded-2xl shadow-xl max-w-md w-full max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-[var(--border)]">
              <div className="font-semibold text-[var(--t1)]">Demote Student</div>
              <button
                onClick={() => setShowDemoteModal(null)}
                className="p-1 hover:bg-[var(--surface-container)] rounded-lg"
              >
                <MaterialIcon className="text-xl text-[var(--t3)]">close</MaterialIcon>
              </button>
            </div>
            <div className="p-6">
              <div className="mb-4">
                <label className="block text-sm font-medium mb-2 text-[var(--on-surface)]" htmlFor="demote-to-class">
                  Demote to Class
                </label>
                <select
                  id="demote-to-class"
                  value={demoteClass}
                  onChange={(e) => setDemoteClass(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)]"
                  required
                >
                  <option value="">Select class...</option>
                  {getPrevClassOptions().map((classItem) => (
                    <option key={classItem.id} value={classItem.id}>
                      {classItem.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mb-5">
                <label className="block text-sm font-medium mb-2 text-[var(--on-surface)]" htmlFor="reason">
                  Reason
                </label>
                <textarea
                  id="reason"
                  value={demoteReason}
                  onChange={(e) => setDemoteReason(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] resize-none"
                  rows={3}
                  placeholder="Reason for demotion..."
                />
              </div>
              <div className="flex gap-3">
                <Button variant="ghost" onClick={() => setShowDemoteModal(null)} className="flex-1">
                  Cancel
                </Button>
                <Button onClick={confirmDemote} disabled={!demoteClass} className="flex-1">
                  Confirm Demote
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
