// Compras planejadas is the visual reference for CRM dialogs.
export const modalFrame = "fixed left-1/2 top-1/2 z-50 flex max-h-[88dvh] w-[calc(100%_-_1.25rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl duration-200 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95";

export const modalScroll = "crm-modal-scroll min-h-0 min-w-0 overflow-y-auto overscroll-contain";
export const modalInset = "grid grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-6";
export const modalHeader = "crm-modal-header flex min-w-0 flex-col gap-1.5 border-b border-border bg-card py-4 pl-4 pr-14 text-left sm:pl-6";
export const modalTitle = "break-words text-xl font-semibold leading-tight tracking-tight";
export const modalFooter = "flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end";
export const modalOverlay = "fixed inset-0 z-50 bg-black/80 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0";
