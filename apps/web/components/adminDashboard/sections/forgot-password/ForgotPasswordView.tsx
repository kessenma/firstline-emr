// apps/web/components/auth/adminDashboard/sections/ForgotPasswordView.tsx

'use client'

import { clinicalDateOr } from "@firstline/shared/i18n";
import { accountTypeWord } from "@firstline/shared/patient";
import React from 'react'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { CopyButton } from "@/components/ui/CopyButton"
import { useForgotPasswordViewModel } from './ForgotPasswordViewModel'
import { TwoFactorResetCard } from './TwoFactorResetCard'
import { TwoFactorResetRequestsCard } from './TwoFactorResetRequestsCard'
import { Search, Loader2, Key, Trash2, LogOut } from 'lucide-react'
import { useConfirmAction } from '../useConfirmAction'
import { ConfirmActionDialog } from '../ConfirmActionDialog'
import { clearExpiredLinksRequest } from '../confirmRequests'

export default function ForgotPasswordView() {
    const {
        token,
        searchQuery,
        setSearchQuery,
        selectedUser,
        handleSearch,
        generateResetLink,
        clearExpiredLinks,
        loading,
        handleLogout,
        sendResetEmail,
    } = useForgotPasswordViewModel()

    // Changes when a two-factor reset request was made or answered, so the list refreshes.
    const [requestsKey, setRequestsKey] = React.useState(0)
    // Clearing expired links asks first (same words as the phone).
    const confirm = useConfirmAction()

    const openPerson = React.useCallback((email: string) => {
        setSearchQuery(email)
        handleSearch(email)
    }, [setSearchQuery, handleSearch])

    // A notification links here with the person: /admin?section=password-reset&email=...
    const openedFromLink = React.useRef(false)
    React.useEffect(() => {
        if (openedFromLink.current) return
        openedFromLink.current = true
        const email = new URLSearchParams(window.location.search).get('email')
        if (email) openPerson(email)
    }, [openPerson])

    const isLinkExpired = React.useCallback(() => {
        if (!selectedUser?.resetLinkExpiration) return false;
        return new Date(selectedUser.resetLinkExpiration) < new Date();
    }, [selectedUser]);

    return (
        <div className="container mx-auto px-4 py-8 flex flex-col gap-8">
            <ConfirmActionDialog confirm={confirm} />
            <TwoFactorResetRequestsCard token={token} refreshKey={requestsKey} onOpen={openPerson} />

            <Card>
                <CardHeader>
                    <CardTitle>Password & 2FA Reset</CardTitle>
                </CardHeader>
                <CardContent>
                    <form onSubmit={(e) => { e.preventDefault(); handleSearch(); }} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="search-email">Search by email</Label>
                            <div className="flex items-center space-x-2">
                                <Input
                                    id="search-email"
                                    type="email"
                                    placeholder="user@example.com"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="grow"
                                />
                                <Button
                                    type="submit"
                                    disabled={loading}
                                >
                                    {loading ? (
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Search className="mr-2 h-4 w-4" />
                                    )}
                                    Search
                                </Button>
                            </div>
                        </div>
                    </form>
                </CardContent>
            </Card>

            {loading && (
                <Card>
                    <CardContent className="p-6">
                        <Skeleton className="w-full h-4 mb-4" />
                        <Skeleton className="w-3/4 h-4 mb-4" />
                        <Skeleton className="w-1/2 h-4" />
                    </CardContent>
                </Card>
            )}

            {selectedUser && !loading && (
                <Card>
                    <CardHeader>
                        <CardTitle>User Details</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2">
                            {[
                                { label: "Name", value: `${selectedUser.firstName} ${selectedUser.lastName}` },
                                { label: "Email", value: selectedUser.email },
                                { label: "Account Type", value: accountTypeWord(selectedUser.accountType) },
                                { label: "Country", value: selectedUser.country },
                                { label: "Language", value: selectedUser.language },
                                { label: "Clinician Specialty", value: selectedUser.doctorSpecialty || 'N/A' },
                                { label: "Approval Date", value: selectedUser.approvalDate ? clinicalDateOr(new Date(selectedUser.approvalDate).toLocaleDateString(), new Date(selectedUser.approvalDate)) : 'N/A' },
                                { label: "# of Password Resets", value: (selectedUser.passwordResetCount ?? 0).toString() },
                            ].map((item, index) => (
                                <div key={index} className="space-y-1">
                                    <dt className="text-sm font-medium text-muted-foreground">{item.label}</dt>
                                    <dd className="text-sm text-foreground">{item.value}</dd>
                                </div>
                            ))}
                        </dl>
                    </CardContent>
                    <CardFooter className="flex flex-col items-start space-y-4">
                        {selectedUser.resetLink ? (
                            <>
                                <div className="text-sm flex items-center gap-2 min-w-0 max-w-full">
                                    <span className="font-medium shrink-0">Reset Link:</span>
                                    <a href={selectedUser.resetLink} className="text-primary hover:underline truncate min-w-0" target="_blank" rel="noopener noreferrer">
                                        {selectedUser.resetLink}
                                    </a>
                                    {/* Copy it to send another way, as the phone's Copy. */}
                                    <CopyButton textToCopy={selectedUser.resetLink} label="Reset link" size="icon-sm" className="shrink-0" />
                                </div>
                                <div className="text-sm">
                                    <span className="font-medium">Expires on:</span>{' '}
                                    {clinicalDateOr(new Date(selectedUser.resetLinkExpiration!).toLocaleString(), new Date(selectedUser.resetLinkExpiration!), "dateTime")}
                                </div>
                                {isLinkExpired() && (
                                    <div className="text-sm text-destructive font-medium">
                                        This link has expired. Please generate a new one.
                                    </div>
                                )}
                            </>
                        ) : (
                            <Button
                                onClick={() => generateResetLink()}
                                disabled={loading}
                            >
                                {loading ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Key className="mr-2 h-4 w-4" />
                                )}
                                Generate Reset Link
                            </Button>
                        )}
                        <Button
                            onClick={() => sendResetEmail()}
                            disabled={loading}
                        >
                            {loading ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                                <Key className="mr-2 h-4 w-4" />
                            )}
                            Send Password Reset Email
                        </Button>
                    </CardFooter>
                </Card>
            )}

            {selectedUser && !loading && (
                <TwoFactorResetCard
                    key={selectedUser.id}
                    userId={selectedUser.id}
                    name={`${selectedUser.firstName} ${selectedUser.lastName}`}
                    token={token}
                    onRequestsChanged={() => setRequestsKey((k) => k + 1)}
                />
            )}

            <Card>
                <CardHeader>
                    <CardTitle>Maintenance</CardTitle>
                </CardHeader>
                <CardContent className="flex justify-between items-center">
                    <Button
                        onClick={() => confirm.ask(clearExpiredLinksRequest(() => clearExpiredLinks()))}
                        disabled={loading}
                    >
                        {loading ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                            <Trash2 className="mr-2 h-4 w-4" />
                        )}
                        Clear Expired Links
                    </Button>
                    <Button
                        onClick={handleLogout}
                        variant="destructive"
                    >
                        <LogOut className="mr-2 h-4 w-4" />
                        Logout
                    </Button>
                </CardContent>
            </Card>
        </div>
    )
}
