import { useSchedulingAction } from "@/features/scheduling/hooks/use-scheduling";
import { ActionError } from "@/features/scheduling/ui/action-error";
import * as m from "@/paraglide/messages";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";

interface ConfirmDeleteDialogProps {
  name: string;
  disabled?: boolean;
  description: string;
  onDelete: (organizationId: string) => Promise<unknown>;
  onClose: () => void;
}

export function ConfirmDeleteDialog({
  name,
  description,
  disabled,
  onDelete,
  onClose,
}: Readonly<ConfirmDeleteDialogProps>) {
  const { run, error, busy } = useSchedulingAction();
  const confirm = async () => {
    if (await run(onDelete, m.scheduling_deleted())) {
      onClose();
    }
  };

  return (
    <AlertDialog open={true} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.scheduling_delete_title({ name })}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <ActionError message={error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{m.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy || disabled}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {m.common_delete()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
