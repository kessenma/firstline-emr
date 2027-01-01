// apps/web/components/adminDashboard/sections/profile-update-requests/ProfileUpdateRequestsView.tsx
'use client';

import { clinicalDateOr } from "@firstline/shared/i18n";
import React, { useState } from 'react';
import {
  CheckCircle,
  XCircle,
  Search,
  X,
  Trash2,
  Clock,
  ShieldAlert,
  User,
  Mail,
  Calendar,
  ArrowRight,
  FileText,
  History,
  MinusCircle,
  Undo2,
} from 'lucide-react';
import { UserProfileLogViewer } from '@/components/user-profile/UserProfileLogViewer';
import { UserProfileProvider } from '@/components/user-profile/UserProfileContext';
import { Button } from "@/components/ui/button";
import { Table } from "@/components/ui/Table/Table";
import { TableColumn } from "@/components/ui/Table/types";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { REQUEST_OUTCOME_LABELS, requestOutcome, requestStatusLabel } from "@firstline/shared/user";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  useProfileUpdateRequestsViewModel,
  ProfileUpdateRequest,
} from './ProfileUpdateRequestsViewModel';
import { useConfirmAction } from '../useConfirmAction';
import { ConfirmActionDialog } from '../ConfirmActionDialog';
import { deleteProfileRequestRequest } from '../confirmRequests';
import { reviewedByLine } from './reviewedBy';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function ProfileUpdateRequestsView() {
  const {
    requests,
    requestsByStatus,
    isLoading,
    searchTerm,
    setSearchTerm,
    filterStatus,
    setFilterStatus,
    selectedRequest,
    setSelectedRequest,
    handleApprove,
    handleDeny,
    handleDelete,
    formatValue,
    getFieldDisplayName,
    refetch,
    isProcessing,
  } = useProfileUpdateRequestsViewModel();

  const [reviewNotes, setReviewNotes] = useState('');
  const [isReviewDialogOpen, setIsReviewDialogOpen] = useState(false);
  const [reviewAction, setReviewAction] = useState<'approve' | 'deny' | null>(null);
  // The person's profile log (every account type / specialty change and decision), per row.
  const [historyFor, setHistoryFor] = useState<ProfileUpdateRequest | null>(null);
  // Deleting a decided request can't be undone: ask first (same words as the phone).
  const confirm = useConfirmAction();

  const openReviewDialog = (request: ProfileUpdateRequest, action: 'approve' | 'deny') => {
    setSelectedRequest(request);
    setReviewAction(action);
    setReviewNotes('');
    setIsReviewDialogOpen(true);
  };

  const closeReviewDialog = () => {
    setIsReviewDialogOpen(false);
    setSelectedRequest(null);
    setReviewAction(null);
    setReviewNotes('');
  };

  const handleConfirmReview = () => {
    if (!selectedRequest || !reviewAction) return;

    if (reviewAction === 'approve') {
      handleApprove(selectedRequest.id, reviewNotes);
    } else {
      handleDeny(selectedRequest.id, reviewNotes);
    }
    closeReviewDialog();
  };

  // Withdrawn (by the sender) and closed (by an admin's direct change) are statuses of their own;
  // a closed one says whether the change matched what was asked, when known.
  const getStatusBadge = (
    status: string,
    request?: { reviewNotes?: string | null; closedMatch?: boolean | null },
  ) => {
    const outcome = requestOutcome({ status, reviewNotes: request?.reviewNotes ?? null });
    switch (outcome) {
      case 'pending':
        return <Badge className="bg-amber-500 hover:bg-amber-600"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
      case 'approved':
        return <Badge className="bg-green-500 hover:bg-green-600"><CheckCircle className="w-3 h-3 mr-1" />Approved</Badge>;
      case 'declined':
        return <Badge className="bg-red-500 hover:bg-red-600"><XCircle className="w-3 h-3 mr-1" />Denied</Badge>;
      default:
        return (
          <Badge variant="outline">
            {requestStatusLabel({ status, reviewNotes: request?.reviewNotes ?? null, closedMatch: request?.closedMatch })}
          </Badge>
        );
    }
  };

  const columns: TableColumn<ProfileUpdateRequest>[] = [
    {
      key: 'userName',
      header: 'User',
      render: (value: string, request: ProfileUpdateRequest) => (
        <div className="flex flex-col">
          <span className="font-medium">{value}</span>
          <span className="text-xs text-muted-foreground">{request.userEmail}</span>
        </div>
      ),
    },
    {
      key: 'fieldName',
      header: 'Field',
      render: (value: string) => (
        <Badge variant="outline">{getFieldDisplayName(value)}</Badge>
      ),
    },
    {
      key: 'currentValue',
      header: 'Current Value',
      render: (value: any, request: ProfileUpdateRequest) => (
        <span className="text-sm">{formatValue(value, request.fieldName)}</span>
      ),
    },
    {
      key: 'requestedValue',
      header: 'Requested Value',
      render: (value: any, request: ProfileUpdateRequest) => (
        <span className="text-sm font-semibold text-primary">{formatValue(value, request.fieldName)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (value: string, request: ProfileUpdateRequest) => {
        // A decided request also says who decided it and their notes (the phone's "Reviewed
        // By" and "Review Notes"), under the badge so the table keeps its width.
        const line = reviewedByLine(request);
        return (
          <div className="flex flex-col items-start gap-1 max-w-[14rem]">
            {getStatusBadge(value, request)}
            {line && (
              <div className="flex flex-col" data-testid="reviewed-by">
                <span className="text-xs text-muted-foreground">
                  {`Reviewed by ${line.by} · ${new Date(line.at).toLocaleDateString()}`}
                </span>
                <span
                  className={`text-xs whitespace-pre-wrap break-words ${line.hasNotes ? 'text-foreground' : 'text-muted-foreground italic'}`}
                >
                  {line.notes}
                </span>
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'requestedAt',
      header: 'Requested',
      render: (value: string) => (
        <span className="text-sm">{clinicalDateOr(new Date(value).toLocaleDateString(), new Date(value))}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (_: any, request: ProfileUpdateRequest) => (
        <div className="flex space-x-2">
          <Button
            onClick={() => setHistoryFor(request)}
            variant="outline"
            size="sm"
            title="Profile log"
            aria-label={`Profile log of ${request.userName}`}
          >
            <History className="w-4 h-4" />
          </Button>
          {request.status === 'pending' && (
            <>
              <Button
                onClick={() => openReviewDialog(request, 'approve')}
                variant="outline"
                size="sm"
                className="bg-green-50 hover:bg-green-100 border-green-200"
                disabled={isProcessing}
              >
                <CheckCircle className="w-4 h-4 text-green-600" />
              </Button>
              <Button
                onClick={() => openReviewDialog(request, 'deny')}
                variant="outline"
                size="sm"
                className="bg-red-50 hover:bg-red-100 border-red-200"
                disabled={isProcessing}
              >
                <XCircle className="w-4 h-4 text-red-600" />
              </Button>
            </>
          )}
          {request.status !== 'pending' && (
            <Button
              onClick={() =>
                confirm.ask(deleteProfileRequestRequest(() => handleDelete(request.id)))
              }
              variant="outline"
              size="sm"
              disabled={isProcessing}
              title="Delete request"
              aria-label={`Delete the request of ${request.userName}`}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="container flex flex-col px-4 py-8 mx-auto">
      <ConfirmActionDialog confirm={confirm} />
      {/* Header with Stats */}
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldAlert className="w-6 h-6 text-amber-500" />
          <h2 className="text-2xl font-bold text-foreground">Profile Update Requests</h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Pending</p>
                <p className="text-2xl font-bold text-amber-600">{requestsByStatus.pending.length}</p>
              </div>
              <Clock className="w-8 h-8 text-amber-500" />
            </div>
          </div>
          <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Approved</p>
                <p className="text-2xl font-bold text-green-600">{requestsByStatus.approved.length}</p>
              </div>
              <CheckCircle className="w-8 h-8 text-green-500" />
            </div>
          </div>
          <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Denied</p>
                <p className="text-2xl font-bold text-red-600">{requestsByStatus.declined.length}</p>
              </div>
              <XCircle className="w-8 h-8 text-red-500" />
            </div>
          </div>
          <div className="bg-muted/40 border border-border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Withdrawn</p>
                <p className="text-2xl font-bold text-foreground" data-testid="requests-withdrawn">{requestsByStatus.withdrawn.length}</p>
              </div>
              <Undo2 className="w-8 h-8 text-muted-foreground" />
            </div>
          </div>
          <div className="bg-muted/40 border border-border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Closed by a direct change</p>
                <p className="text-2xl font-bold text-foreground" data-testid="requests-closed">{requestsByStatus.closed.length}</p>
              </div>
              <MinusCircle className="w-8 h-8 text-muted-foreground" />
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col mb-4 space-y-4 sm:flex-row sm:justify-between sm:space-y-0 sm:space-x-4">
        <div className="relative w-full sm:w-64">
          <Input
            type="text"
            placeholder="Search by name or email"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pr-10"
          />
          {searchTerm && (
            <Button
              onClick={() => setSearchTerm('')}
              variant="ghost"
              size="sm"
              className="absolute right-2 top-1/2 transform -translate-y-1/2"
            >
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>

        <div className="flex gap-2">
          <Select value={filterStatus} onValueChange={(value: any) => setFilterStatus(value)}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Requests</SelectItem>
              <SelectItem value="pending">Pending Only</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="declined">Denied</SelectItem>
              <SelectItem value="withdrawn">Withdrawn</SelectItem>
              <SelectItem value="closed">Closed by a direct change</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto w-full">
        {isLoading ? (
          <div className="py-4 text-center bg-card text-foreground">Loading requests...</div>
        ) : requests.length > 0 ? (
          <Table
            data={requests}
            columns={columns}
            backgroundColor="background"
            textColor="foreground"
            borderColor="border"
            headerBackgroundColor="muted"
            headerTextColor="muted-foreground"
            hoverBackgroundColor="muted/50"
            hoverTextColor="foreground"
            stickyHeader={true}
          />
        ) : (
          <div className="py-8 text-center bg-card text-foreground rounded-lg border">
            <ShieldAlert className="w-12 h-12 mx-auto mb-2 text-muted-foreground" />
            <p className="text-lg font-medium">No profile update requests found</p>
            <p className="text-sm text-muted-foreground mt-1">
              {filterStatus !== 'all'
                ? `No ${REQUEST_OUTCOME_LABELS[filterStatus].toLowerCase()} requests at this time.`
                : 'There are no profile update requests to display.'}
            </p>
          </div>
        )}
      </div>

      {/* Review Dialog */}
      <Dialog open={isReviewDialogOpen} onOpenChange={closeReviewDialog}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {reviewAction === 'approve' ? (
                <CheckCircle className="w-5 h-5 text-green-600" />
              ) : (
                <XCircle className="w-5 h-5 text-red-600" />
              )}
              {reviewAction === 'approve' ? 'Approve' : 'Deny'} Profile Update Request
            </DialogTitle>
            <DialogDescription>
              Review the details and provide optional notes for your decision.
            </DialogDescription>
          </DialogHeader>

          {selectedRequest && (
            <div className="space-y-4 py-4">
              {/* User Info */}
              <div className="bg-muted rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium">{selectedRequest.userName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{selectedRequest.userEmail}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">
                    Requested: {clinicalDateOr(new Date(selectedRequest.requestedAt).toLocaleString(), new Date(selectedRequest.requestedAt), "dateTime")}
                  </span>
                </div>
              </div>

              {/* Change Details */}
              <div className="border rounded-lg p-4 space-y-3">
                <div className="flex items-center gap-2 mb-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium">Change Details</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{getFieldDisplayName(selectedRequest.fieldName)}</Badge>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground mb-1">Current:</p>
                    <p className="text-sm font-medium">{formatValue(selectedRequest.currentValue, selectedRequest.fieldName)}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground mb-1">Requested:</p>
                    <p className="text-sm font-medium text-primary">
                      {formatValue(selectedRequest.requestedValue, selectedRequest.fieldName)}
                    </p>
                  </div>
                </div>
              </div>

              {/* What changed on this profile before */}
              <UserProfileProvider>
                <UserProfileLogViewer userId={selectedRequest.userId} />
              </UserProfileProvider>

              {/* Review Notes */}
              <div className="space-y-2">
                <Label htmlFor="reviewNotes">
                  Review Notes <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id="reviewNotes"
                  placeholder="Add any notes about your decision..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  rows={3}
                />
              </div>

              {/* Action Warning */}
              <div className={`rounded-lg p-3 ${
                reviewAction === 'approve'
                  ? 'bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900'
                  : 'bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900'
              }`}>
                <p className={`text-sm ${
                  reviewAction === 'approve'
                    ? 'text-green-900 dark:text-green-200'
                    : 'text-red-900 dark:text-red-200'
                }`}>
                  {reviewAction === 'approve' ? (
                    <>
                      <strong>Approving</strong> this request will update the user's profile immediately
                      with the requested value.
                    </>
                  ) : (
                    <>
                      <strong>Denying</strong> this request will reject the change and keep the
                      current value. The user will be able to see the denial.
                    </>
                  )}
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={closeReviewDialog}
              disabled={isProcessing}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmReview}
              disabled={isProcessing}
              variant={reviewAction === 'approve' ? 'default' : 'destructive'}
              className={reviewAction === 'approve' ? 'bg-green-600 hover:bg-green-700' : undefined}
            >
              {isProcessing ? 'Processing...' : `Confirm ${reviewAction === 'approve' ? 'Approval' : 'Denial'}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Profile log */}
      <Dialog open={historyFor !== null} onOpenChange={(open) => !open && setHistoryFor(null)}>
        <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="w-5 h-5" />
              Profile log: {historyFor?.userName}
            </DialogTitle>
            <DialogDescription>
              Every change to this person's profile, including approved and declined requests.
            </DialogDescription>
          </DialogHeader>
          {historyFor && (
            <UserProfileProvider>
              <UserProfileLogViewer userId={historyFor.userId} defaultOpen />
            </UserProfileProvider>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
