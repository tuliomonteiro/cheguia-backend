"use client";

import { useSyncExternalStore } from "react";

export type Lang = "pt" | "es";

export interface Messages {
  // chat
  signOut: string;
  newChat: string;
  untitledChat: string;
  emptyPrompt: string;
  sources: string;
  inputPlaceholder: string;
  send: string;
  sending: string;
  sendFailed: string;
  loading: string;
  deleteChat: string;
  openMenu: string;
  closeMenu: string;
  deleteConfirm: string;
  deleteFailed: string;
  feedbackUp: string;
  feedbackDown: string;
  feedbackFailed: string;
  // login
  loginTitle: string;
  email: string;
  password: string;
  signIn: string;
  signingIn: string;
  loginFailed: string;
  noAccount: string;
  registerLink: string;
  // register
  registerTitle: string;
  username: string;
  confirmPassword: string;
  languageLabel: string;
  portuguese: string;
  spanish: string;
  createAccount: string;
  creatingAccount: string;
  registerFailed: string;
  haveAccount: string;
  signInLink: string;
  // settings
  settings: string;
  backToChat: string;
  languageSaved: string;
  changePasswordTitle: string;
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
  passwordChanged: string;
  passwordChangeFailed: string;
  save: string;
  saving: string;
  // infrastructure
  apiWaking: string;
  disclaimer: string;
}

const MESSAGES: Record<Lang, Messages> = {
  pt: {
    signOut: "Sair",
    newChat: "+ Nova conversa",
    untitledChat: "Conversa sem título",
    emptyPrompt: "Pergunte sobre imigração, impostos, ANDE ou bancos no Paraguai.",
    sources: "Fontes:",
    inputPlaceholder: "Digite sua pergunta…",
    send: "Enviar",
    sending: "Enviando…",
    sendFailed: "Não foi possível enviar a mensagem.",
    loading: "Carregando…",
    deleteChat: "Apagar conversa",
    openMenu: "Abrir conversas",
    closeMenu: "Fechar conversas",
    deleteConfirm: "Apagar esta conversa? Esta ação não pode ser desfeita.",
    deleteFailed: "Não foi possível apagar a conversa.",
    feedbackUp: "Resposta útil",
    feedbackDown: "Resposta não útil",
    feedbackFailed: "Não foi possível registrar sua avaliação.",
    loginTitle: "Entrar na Cheguia",
    email: "E-mail",
    password: "Senha",
    signIn: "Entrar",
    signingIn: "Entrando…",
    loginFailed: "Não foi possível entrar.",
    noAccount: "Não tem conta?",
    registerLink: "Cadastre-se",
    registerTitle: "Crie sua conta Cheguia",
    username: "Nome de usuário",
    confirmPassword: "Confirme a senha",
    languageLabel: "Idioma",
    portuguese: "Português",
    spanish: "Espanhol",
    createAccount: "Criar conta",
    creatingAccount: "Criando conta…",
    registerFailed: "Não foi possível criar a conta.",
    haveAccount: "Já tem uma conta?",
    signInLink: "Entrar",
    settings: "Configurações",
    backToChat: "← Voltar ao chat",
    languageSaved: "Idioma atualizado.",
    changePasswordTitle: "Alterar senha",
    currentPassword: "Senha atual",
    newPassword: "Nova senha",
    confirmNewPassword: "Confirme a nova senha",
    passwordChanged: "Senha alterada com sucesso.",
    passwordChangeFailed: "Não foi possível alterar a senha.",
    save: "Salvar",
    saving: "Salvando…",
    apiWaking:
      "Estamos ligando o servidor — isso pode levar até um minuto na primeira vez. Sua mensagem não foi perdida; tente novamente em instantes.",
    disclaimer:
      "O Cheguia é um assistente de IA e pode errar. As regras paraguaias mudam com frequência: confirme na fonte oficial antes de pagar taxas, viajar ou contar prazos. Isto é orientação, não assessoria jurídica.",
  },
  es: {
    signOut: "Salir",
    newChat: "+ Nueva conversación",
    untitledChat: "Conversación sin título",
    emptyPrompt: "Preguntá sobre migraciones, impuestos, ANDE o bancos en Paraguay.",
    sources: "Fuentes:",
    inputPlaceholder: "Escribí tu pregunta…",
    send: "Enviar",
    sending: "Enviando…",
    sendFailed: "No se pudo enviar el mensaje.",
    loading: "Cargando…",
    deleteChat: "Eliminar conversación",
    openMenu: "Abrir conversaciones",
    closeMenu: "Cerrar conversaciones",
    deleteConfirm: "¿Eliminar esta conversación? Esta acción no se puede deshacer.",
    deleteFailed: "No se pudo eliminar la conversación.",
    feedbackUp: "Respuesta útil",
    feedbackDown: "Respuesta no útil",
    feedbackFailed: "No se pudo registrar tu valoración.",
    loginTitle: "Iniciar sesión en Cheguia",
    email: "Correo electrónico",
    password: "Contraseña",
    signIn: "Iniciar sesión",
    signingIn: "Iniciando sesión…",
    loginFailed: "No se pudo iniciar sesión.",
    noAccount: "¿No tenés cuenta?",
    registerLink: "Registrate",
    registerTitle: "Creá tu cuenta Cheguia",
    username: "Nombre de usuario",
    confirmPassword: "Confirmá la contraseña",
    languageLabel: "Idioma",
    portuguese: "Portugués",
    spanish: "Español",
    createAccount: "Crear cuenta",
    creatingAccount: "Creando cuenta…",
    registerFailed: "No se pudo crear la cuenta.",
    haveAccount: "¿Ya tenés cuenta?",
    signInLink: "Iniciar sesión",
    settings: "Configuración",
    backToChat: "← Volver al chat",
    languageSaved: "Idioma actualizado.",
    changePasswordTitle: "Cambiar contraseña",
    currentPassword: "Contraseña actual",
    newPassword: "Nueva contraseña",
    confirmNewPassword: "Confirmá la nueva contraseña",
    passwordChanged: "Contraseña cambiada con éxito.",
    passwordChangeFailed: "No se pudo cambiar la contraseña.",
    save: "Guardar",
    saving: "Guardando…",
    apiWaking:
      "Estamos encendiendo el servidor — la primera vez puede tardar hasta un minuto. Tu mensaje no se perdió; probá de nuevo en un momento.",
    disclaimer:
      "Cheguia es un asistente de IA y puede equivocarse. Las reglas paraguayas cambian seguido: confirmá en la fuente oficial antes de pagar aranceles, viajar o contar plazos. Esto es orientación, no asesoramiento legal.",
  },
};

/**
 * Resolve the UI language: an explicit preference ("pt"/"es", e.g. the
 * logged-in user's language_preference) wins; otherwise the browser
 * language; Spanish is the fallback, matching the backend default.
 */
export function resolveLang(pref?: string): Lang {
  if (pref === "pt" || pref === "es") return pref;
  if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("pt")) {
    return "pt";
  }
  return "es";
}

const subscribeNever = () => () => {};

/**
 * Current UI language, hydration-safe: pages are statically prerendered
 * without a navigator, so the server snapshot is the preference (or the
 * Spanish fallback) and browser detection kicks in on the client.
 */
export function useLang(pref?: string): Lang {
  return useSyncExternalStore(
    subscribeNever,
    () => resolveLang(pref),
    () => (pref === "pt" || pref === "es" ? pref : "es"),
  );
}

/** Messages for the current language (see useLang). */
export function useMessages(pref?: string): Messages {
  return MESSAGES[useLang(pref)];
}
