// apps/web/components/auth/signup/policy-and-terms/TermsAgreementDrawer.tsx
//
// "I agree to the Terms of Service and Privacy Policy" on the signup form. The
// documents are the organization's published ones (or the built-in text); the
// versions shown are kept so the signup records what was agreed to.
import React, { useEffect } from 'react';
import { t } from "@firstline/shared/i18n";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import LegalDocumentView from '@/components/legal/LegalDocumentView';
import { useLegalDocument } from '@/components/legal/useLegalDocument';
import { useSignupContext } from '../container/SignupContext';
import { Button } from "@/components/ui/button";

const TermsAgreementDrawer: React.FC = () => {
    const { agreedToTerms, setAgreedToTerms, isDrawerOpen, setIsDrawerOpen, setAgreementVersions } = useSignupContext();
    const terms = useLegalDocument('staff_terms');
    const privacy = useLegalDocument('staff_privacy');

    useEffect(() => {
        setAgreementVersions({
            staff_terms: terms.doc?.versionId ?? null,
            staff_privacy: privacy.doc?.versionId ?? null,
        });
    }, [terms.doc?.versionId, privacy.doc?.versionId, setAgreementVersions]);

    const handleAgreementChange = (checked: boolean) => {
        setAgreedToTerms(checked);
    };

    const openDrawer = () => setIsDrawerOpen(true);
    const closeDrawer = () => setIsDrawerOpen(false);

    const loading = <p className="p-4 text-muted-foreground">Loading…</p>;

    return (
        <div className="flex items-center space-x-2">
            <Checkbox
                className='h-5 w-5 border-2 m-2'
                id="terms"
                checked={agreedToTerms}
                onCheckedChange={handleAgreementChange}
            />
            <Label
                htmlFor="terms"
                className="text-center text-foreground font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
                {t("I agree to the")}
                <Button
                    variant={'link'}
                    type="button"
                    onClick={openDrawer}
                    className="ml-1 object-right mt-1 border-secondary border-2"
                >
                    Terms of Service and Privacy Policy
                </Button>
            </Label>
            <Drawer isOpen={isDrawerOpen} onClose={closeDrawer}>
                <DrawerContent className="bg-background text-primary" size="75%">
                    <div className="max-w-3xl mx-auto">
                        <Accordion type="single" collapsible>
                            <AccordionItem className={'border-primary border-2 mt-36 hover:border-accent'} value="terms">
                                <AccordionTrigger>Terms of Service</AccordionTrigger>
                                <AccordionContent>
                                    {terms.doc ? <LegalDocumentView document={terms.doc.content} /> : loading}
                                </AccordionContent>
                            </AccordionItem>
                            <AccordionItem className={'border-primary border-2 mt-24 hover:border-accent'} value="privacy">
                                <AccordionTrigger>Privacy Policy</AccordionTrigger>
                                <AccordionContent>
                                    {privacy.doc ? <LegalDocumentView document={privacy.doc.content} /> : loading}
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                    </div>
                </DrawerContent>
            </Drawer>
        </div>
    );
};

export default TermsAgreementDrawer;
