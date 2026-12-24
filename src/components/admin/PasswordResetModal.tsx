"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import * as React from "react";
import { generateTemporaryPassword } from "@/app/actions/admin";
import { Button } from "@/components/ui/Button";
import {
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "@/components/ui/Modal";

export function PasswordResetModal({
  person,
  isOpen,
  onClose,
}: {
  person: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
  } | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  const [isResettingPassword, setIsResettingPassword] = React.useState(false);
  const [resetError, setResetError] = React.useState("");
  const [tempPassword, setTempPassword] = React.useState("");

  const handleResetPassword = async () => {
    if (!person) return;
    setResetError("");
    setIsResettingPassword(true);

    const result = await generateTemporaryPassword(person.id);

    if (result.success) {
      setTempPassword(result.tempPassword ?? "");
    } else {
      setResetError(result.error || "Error al generar contraseña temporal");
      setIsResettingPassword(false);
    }
  };

  const handleCopyPassword = () => {
    navigator.clipboard.writeText(tempPassword);
    alert("Contraseña copiada al portapapeles");
  };

  const handleClosePasswordModal = () => {
    onClose();
    setTempPassword("");
    setResetError("");
    setIsResettingPassword(false);
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClosePasswordModal}>
      <ModalHeader onClose={handleClosePasswordModal}>
        <ModalTitle className="text-2xl font-black uppercase tracking-tighter text-center">
          Resetear <span className="text-primary">Contraseña</span>
        </ModalTitle>
      </ModalHeader>
      <ModalContent className="pt-4 space-y-6">
        {tempPassword ? (
          <div className="space-y-4">
            <div className="bg-green-50 rounded-xl p-4 border border-green-200 flex gap-3">
              <CheckCircle2
                size={20}
                className="text-green-600 shrink-0 mt-0.5"
              />
              <div>
                <p className="text-sm font-black text-green-700 mb-1">
                  ¡Contraseña Generada!
                </p>
                <p className="text-xs text-green-600/70 leading-relaxed">
                  Se ha generado una contraseña temporal. El usuario deberá
                  cambiarla en su próximo inicio de sesión.
                </p>
              </div>
            </div>

            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <p className="text-xs font-black text-gray-500 mb-2 uppercase tracking-widest">
                Contraseña Temporal:
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-sm font-bold text-secondary bg-white rounded-lg px-3 py-2 border border-gray-200">
                  {tempPassword}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopyPassword}
                  className="rounded-lg"
                >
                  Copiar
                </Button>
              </div>
              <p className="text-[10px] text-gray-400 mt-2">
                Comparte esta contraseña con el usuario de forma segura.
              </p>
            </div>

            <div className="bg-blue-50 rounded-xl p-3 border border-blue-200 flex gap-3">
              <AlertCircle
                size={18}
                className="text-blue-600 shrink-0 mt-0.5"
              />
              <div>
                <p className="text-[10px] font-bold text-blue-700 uppercase tracking-widest mb-1">
                  Próximos Pasos:
                </p>
                <ul className="text-[10px] text-blue-600/70 space-y-1 list-disc ml-4">
                  <li>Comunica la contraseña temporal al usuario</li>
                  <li>El usuario deberá cambiarla al ingresar</li>
                  <li>Se forzará el cambio de contraseña en el primer login</li>
                </ul>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-amber-50 rounded-xl p-4 border border-amber-200 flex gap-3">
              <AlertCircle
                size={20}
                className="text-amber-600 shrink-0 mt-0.5"
              />
              <div>
                <p className="text-sm font-black text-amber-700 mb-1">
                  Acción Irreversible
                </p>
                <p className="text-xs text-amber-600/70 leading-relaxed">
                  Al resetear la contraseña, se generará una contraseña
                  temporal. El usuario deberá crear una nueva contraseña en su
                  próximo inicio de sesión.
                </p>
              </div>
            </div>

            {resetError && (
              <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-xs font-bold rounded-xl text-center uppercase tracking-widest">
                {resetError}
              </div>
            )}

            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <p className="text-sm font-black text-secondary mb-3">Usuario:</p>
              <p className="text-base font-bold text-secondary">
                {person?.firstName} {person?.lastName}
              </p>
              <p className="text-xs text-gray-400 mt-1">{person?.phone}</p>
            </div>
          </div>
        )}
      </ModalContent>
      <ModalFooter>
        <Button
          variant="outline"
          className="flex-1 rounded-xl"
          disabled={isResettingPassword && !tempPassword}
          onClick={handleClosePasswordModal}
        >
          {tempPassword ? "Listo" : "Cancelar"}
        </Button>
        {!tempPassword && (
          <Button
            className="flex-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white shadow-lg shadow-amber-600/20"
            disabled={isResettingPassword}
            onClick={handleResetPassword}
          >
            {isResettingPassword ? "Generando..." : "Generar Contraseña"}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
}
