// apps/web/components/ui/icon-button.tsx
import React from 'react';
import { Button, ButtonProps } from '@/components/ui/button';

interface IconButtonProps extends ButtonProps {
    icon: React.ReactNode;
}

/**
 * @deprecated Use `IconButton` from `@/components/ui/button` (required spoken `label`, hover
 * feedback, sizes icon-sm/icon/icon-lg). This one stays until Phase 5c moves its users.
 */
export const IconButton: React.FC<IconButtonProps> = ({ icon, className, ...props }) => {
    return (
        <Button
            variant="ghost"
            size="icon"
            className={`p-0 hover:bg-transparent ${className}`}
            {...props}
        >
            {icon}
        </Button>
    );
};
