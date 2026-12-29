'use client';

import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import AdminPopupModal, { PopupOptions, PopupType, PopupItemSummary } from '@/components/AdminPopupModal';

interface ConfirmArgs {
  title: string;
  subtitle?: string;
  message: React.ReactNode;
  type?: PopupType;
  itemTitle?: string;
  itemSubtitle?: string;
  itemSummary?: PopupItemSummary;
  confirmText?: string;
  cancelText?: string;
  celebrate?: boolean;
}

interface AlertArgs {
  title: string;
  subtitle?: string;
  message: React.ReactNode;
  type?: PopupType;
  itemTitle?: string;
  itemSubtitle?: string;
  itemSummary?: PopupItemSummary;
  buttonText?: string;
  celebrate?: boolean;
}

export type UnsavedChoice = 'save' | 'discard' | 'cancel';

interface UnsavedArgs {
  title?: string;
  subtitle?: string;
  message?: React.ReactNode;
  itemTitle?: string;
  itemSubtitle?: string;
  saveText?: string;
  discardText?: string;
  cancelText?: string;
}

interface AdminPopupContextType {
  confirm: (args: ConfirmArgs) => Promise<boolean>;
  alert: (args: AlertArgs) => Promise<void>;
  promptUnsaved: (args?: UnsavedArgs) => Promise<UnsavedChoice>;
  showPopup: (options: PopupOptions) => void;
  closePopup: () => void;
}

const AdminPopupContext = createContext<AdminPopupContextType | null>(null);

export function AdminPopupProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentOptions, setCurrentOptions] = useState<PopupOptions | null>(null);
  const resolverRef = useRef<((value: unknown) => void) | null>(null);
  const defaultCancelRef = useRef<unknown>(false);

  const closePopup = useCallback(() => {
    setIsOpen(false);
    if (resolverRef.current) {
      resolverRef.current(defaultCancelRef.current);
      resolverRef.current = null;
    }
  }, []);

  const showPopup = useCallback((options: PopupOptions) => {
    defaultCancelRef.current = false;
    setCurrentOptions(options);
    setIsOpen(true);
  }, []);

  const confirm = useCallback((args: ConfirmArgs): Promise<boolean> => {
    return new Promise((resolve) => {
      defaultCancelRef.current = false;
      resolverRef.current = resolve as (value: unknown) => void;
      setCurrentOptions({
        ...args,
        showCancel: true,
        onConfirm: () => {
          resolve(true);
          resolverRef.current = null;
        },
        onCancel: () => {
          resolve(false);
          resolverRef.current = null;
        },
      });
      setIsOpen(true);
    });
  }, []);

  const alert = useCallback((args: AlertArgs): Promise<void> => {
    return new Promise((resolve) => {
      defaultCancelRef.current = undefined;
      resolverRef.current = (() => resolve()) as (value: unknown) => void;
      setCurrentOptions({
        ...args,
        showCancel: false,
        confirmText: args.buttonText || (args.type === 'created' || args.type === 'add' ? 'Awesome!' : 'OK'),
        onConfirm: () => {
          resolve();
          resolverRef.current = null;
        },
        onCancel: () => {
          resolve();
          resolverRef.current = null;
        },
      });
      setIsOpen(true);
    });
  }, []);

  const promptUnsaved = useCallback((args: UnsavedArgs = {}): Promise<UnsavedChoice> => {
    return new Promise((resolve) => {
      defaultCancelRef.current = 'cancel';
      resolverRef.current = resolve as (value: unknown) => void;
      setCurrentOptions({
        type: 'warning',
        title: args.title || 'Unsaved Changes',
        subtitle: args.subtitle || 'Save Before Leaving?',
        message:
          args.message ||
          'You have unsaved changes. Save your updates before going back, or discard them.',
        itemTitle: args.itemTitle,
        itemSubtitle: args.itemSubtitle,
        confirmText: args.saveText || 'Save Changes',
        cancelText: args.cancelText || 'Keep Editing',
        discardText: args.discardText || 'Discard & Leave',
        showCancel: true,
        onConfirm: () => {
          resolve('save');
          resolverRef.current = null;
        },
        onDiscard: () => {
          resolve('discard');
          resolverRef.current = null;
        },
        onCancel: () => {
          resolve('cancel');
          resolverRef.current = null;
        },
      });
      setIsOpen(true);
    });
  }, []);

  return (
    <AdminPopupContext.Provider value={{ confirm, alert, promptUnsaved, showPopup, closePopup }}>
      {children}
      <AdminPopupModal
        isOpen={isOpen}
        options={currentOptions}
        onClose={closePopup}
      />
    </AdminPopupContext.Provider>
  );
}

export function useAdminPopup(): AdminPopupContextType {
  const context = useContext(AdminPopupContext);
  if (!context) {
    throw new Error('useAdminPopup must be used within an AdminPopupProvider');
  }
  return context;
}
