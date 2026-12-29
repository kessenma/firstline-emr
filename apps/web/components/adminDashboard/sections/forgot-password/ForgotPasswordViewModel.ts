// apps/web/components/adminDashboard/sections/ForgotPasswordViewModel.tsx

import { useSession, signOut } from 'next-auth/react';
import { clearCallDirectoryCache } from '@/stores/useCallDirectoryStore';
import { useState, useCallback } from 'react';
import { useToast } from '@/components/hooks/useToast';
import { useQueryClient, useMutation } from '@tanstack/react-query';

interface User {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    accountType: string;
    country?: string;
    language?: string;
    doctorSpecialty?: string;
    approvalDate?: Date;
    passwordResetCount?: number;
    resetLink?: string;
    resetLinkExpiration?: string;
}

export function useForgotPasswordViewModel() {
    const { data: session } = useSession();
    const token = session?.user.token;
    const { setToast } = useToast();
    const queryClient = useQueryClient();

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedUser, setSelectedUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(false);

    // Search for user by email (the typed one, or one given, e.g. from a notification link)
    const handleSearch = useCallback(async (email?: string) => {
        const query = (email ?? searchQuery).trim();
        if (!query) return;

        setLoading(true);
        try {
            const res = await fetch(`/api/admin/GET/forgot-password/user-search?email=${encodeURIComponent(query)}`, {
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
            });
            if (!res.ok) {
                // The route's own sentence ("No account has this email address": it matches the
                // whole address only).
                const body = await res.json().catch(() => ({}));
                setSelectedUser(null);
                setToast({
                    title: res.status === 404 ? 'Not found' : 'Error',
                    description: typeof body?.error === 'string' ? body.error : 'Failed to search user.',
                    variant: 'destructive',
                });
                return;
            }
            const data = await res.json();
            setSelectedUser(data.user || null);
        } catch (error) {
            console.error('Error searching user:', error);
            setToast({
                title: 'Error',
                description: 'Failed to search user.',
                variant: 'destructive',
            });
        } finally {
            setLoading(false);
        }
    }, [searchQuery, token, setToast]);

    // Generate a temporary reset link for the user
    const generateResetLink = useMutation({
        mutationFn: async () => {
            if (!selectedUser) throw new Error('No user selected');
            const response = await fetch('/api/admin/POST/forgot-password-link', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ userId: selectedUser.id }),
            });
            if (!response.ok) throw new Error('Failed to generate reset link');
            return response.json();
        },
        onSuccess: (data) => {
            setSelectedUser((prev) =>
                prev ? { ...prev, resetLink: data.resetLink, resetLinkExpiration: data.resetLinkExpiration } : null
            );
            setToast({
                title: 'Success',
                description: 'Password reset link generated.',
                variant: 'default',
            });
        },
        onError: (error: any) => {
            setToast({
                title: 'Error',
                description: error.message || 'Failed to generate reset link.',
                variant: 'destructive',
            });
        },
    });

    const clearExpiredLinks = useMutation({
        mutationFn: async () => {
            const response = await fetch('/api/admin/POST/clear-expired-password-links', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
            });
            if (!response.ok) {
                // 401: the dashboard's session-ended dialog opens (AdminSessionEnded); 403 is
                // a signed-in person who isn't an admin: say the route's words.
                const body = await response.json().catch(() => ({}));
                if (response.status === 401) throw new Error('SESSION_ENDED');
                throw new Error(
                    typeof body?.message === 'string' ? body.message
                        : typeof body?.error === 'string' ? body.error
                        : 'Failed to clear expired links',
                );
            }
            return response.json();
        },
        onSuccess: (data) => {
            setToast({
                title: 'Success',
                description: `Cleared ${data.modifiedCount} expired link(s).`,
                variant: 'default',
            });

            if (selectedUser?.resetLinkExpiration && new Date(selectedUser.resetLinkExpiration) < new Date()) {
                setSelectedUser(prev => prev ? { ...prev, resetLink: undefined, resetLinkExpiration: undefined } : null);
            }

            queryClient.invalidateQueries({ queryKey: ['newSignups'] });
        },
        onError: (error: any) => {
            // An ended session is said once, by the dashboard's dialog.
            if (error.message === 'SESSION_ENDED') return;
            setToast({
                title: 'Error',
                description: error.message || 'Failed to clear expired links.',
                variant: 'destructive',
            });
        },
    });

    const handleLogout = async () => {
        clearCallDirectoryCache();
        await signOut({ callbackUrl: '/login' });
    };

    const sendResetEmail = useMutation({
        mutationFn: async () => {
            if (!selectedUser) throw new Error('No user selected');
            const response = await fetch('/api/admin/POST/send-password-reset-email', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ userId: selectedUser.id }),
            });
            if (!response.ok) throw new Error('Failed to send password reset email');
            return response.json();
        },
        onSuccess: () => {
            setToast({
                title: 'Success',
                description: 'Password reset email sent successfully.',
                variant: 'default',
            });
        },
        onError: (error: any) => {
            setToast({
                title: 'Error',
                description: error.message || 'Failed to send password reset email.',
                variant: 'destructive',
            });
        },
    });

    return {
        token,
        searchQuery,
        setSearchQuery,
        selectedUser,
        handleSearch,
        generateResetLink: generateResetLink.mutate,
        clearExpiredLinks: clearExpiredLinks.mutate,
        sendResetEmail: sendResetEmail.mutate,
        loading: loading || generateResetLink.isPending || clearExpiredLinks.isPending || sendResetEmail.isPending,
        handleLogout,
    };
}

