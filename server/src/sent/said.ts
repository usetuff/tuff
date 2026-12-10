import { atOf, one, type Language } from '../words.js'

/**
 * Every word Tuff sends out — a letter, a push, the line a note carries —
 * as `[en, fr, pt]`, lifted out of the code that sends it so that it can
 * be held to a snapshot before it moves to a file a language
 * (`server/test/sent-snapshot.test.ts`).
 */
export const SAID = {
  /* What a letter adds of its own — `mail.ts`. */
  letter: {
    colon: [':', ' :', ':'],
    /* A note says it with a plain space, as it always did. */
    noteColon: [':', ' :', ':'],
    fallback: [
      'If the button doesn’t work, open this link:',
      'Si le bouton ne fonctionne pas, ouvrez ce lien :',
      'Se o botão não funcionar, abra este link:',
    ],
  },
  /* Six digits for something that cannot be taken back — `auth/address.ts`. */
  mailCode: {
    subject: [
      (code: string) => `${code} is your Tuff code`,
      (code: string) => `${code} est votre code Tuff`,
      (code: string) => `${code} é seu código do Tuff`,
    ],
    code: [
      (code: string) => `Your code is ${code}. It works for ten minutes.`,
      (code: string) => `Votre code est ${code}. Il est valable dix minutes.`,
      (code: string) => `Seu código é ${code}. Ele vale por dez minutos.`,
    ],
    whoTwofaOff: [
      'Someone signed in to your Tuff account asked to turn off two-factor authentication. If this wasn’t you, don’t share the code, and sign out your other devices from your account.',
      'Une personne connectée à votre compte Tuff a demandé à désactiver l’authentification à deux facteurs. Si ce n’était pas vous, ne communiquez pas ce code et déconnectez vos autres appareils depuis votre compte.',
      'Alguém conectado à sua conta do Tuff pediu para desativar a autenticação de dois fatores. Se não foi você, não compartilhe o código e encerre a sessão nos seus outros dispositivos pela sua conta.',
    ],
    whoTwofa: [
      'Someone signed in to your Tuff account asked to turn on two-factor authentication. If this wasn’t you, don’t share the code, and sign out your other devices from your account.',
      'Une personne connectée à votre compte Tuff a demandé à activer l’authentification à deux facteurs. Si ce n’était pas vous, ne communiquez pas ce code et déconnectez vos autres appareils depuis votre compte.',
      'Alguém conectado à sua conta do Tuff pediu para ativar a autenticação de dois fatores. Se não foi você, não compartilhe o código e encerre a sessão nos seus outros dispositivos pela sua conta.',
    ],
    whoWays: [
      'Someone signed in to your Tuff account asked to add or remove a way to sign in. If this wasn’t you, don’t share the code, and sign out your other devices from your account.',
      'Une personne connectée à votre compte Tuff a demandé à ajouter ou à retirer un moyen de connexion. Si ce n’était pas vous, ne communiquez pas ce code et déconnectez vos autres appareils depuis votre compte.',
      'Alguém conectado à sua conta do Tuff pediu para adicionar ou remover uma forma de entrar. Se não foi você, não compartilhe o código e encerre a sessão nos seus outros dispositivos pela sua conta.',
    ],
    whoMail: [
      'Someone signed in to your Tuff account asked to change how this server sends email. If this wasn’t you, don’t share the code, and sign out your other devices from your account.',
      'Une personne connectée à votre compte Tuff a demandé à modifier la façon dont ce serveur envoie les e-mails. Si ce n’était pas vous, ne communiquez pas ce code et déconnectez vos autres appareils depuis votre compte.',
      'Alguém conectado à sua conta do Tuff pediu para mudar a forma como este servidor envia e-mails. Se não foi você, não compartilhe o código e encerre a sessão nos seus outros dispositivos pela sua conta.',
    ],
    whoLeave: [
      'Someone signed in to your Tuff account asked to delete it or to hand a workspace over. If this wasn’t you, don’t share the code, and sign out your other devices from your account.',
      'Une personne connectée à votre compte Tuff a demandé à le supprimer ou à transférer un espace de travail. Si ce n’était pas vous, ne communiquez pas ce code et déconnectez vos autres appareils depuis votre compte.',
      'Alguém conectado à sua conta do Tuff pediu para excluí-la ou para transferir um espaço de trabalho. Se não foi você, não compartilhe o código e encerre a sessão nos seus outros dispositivos pela sua conta.',
    ],
    open: ['Open Tuff', 'Ouvrir Tuff', 'Abrir o Tuff'],
  },
  /* Two-factor authentication turned on — `auth/address.ts`. */
  factorOn: {
    subject: [
      'Two-factor authentication is on for your Tuff account',
      'L’authentification à deux facteurs est activée sur votre compte Tuff',
      'A autenticação de dois fatores está ativada na sua conta do Tuff',
    ],
    what: [
      'Signing in to your Tuff account now asks for a code from an authenticator app.',
      'La connexion à votre compte Tuff demande maintenant un code d’une application d’authentification.',
      'Para entrar na sua conta do Tuff, agora é preciso um código de um app autenticador.',
    ],
    then: [
      'If this wasn’t you, reset your password from the sign-in page within seven days. That turns two-factor authentication off and signs everyone out.',
      'Si ce n’était pas vous, réinitialisez votre mot de passe depuis la page de connexion dans les sept jours. Cela désactive l’authentification à deux facteurs et déconnecte tout le monde.',
      'Se não foi você, redefina sua senha na página de entrada em até sete dias. Isso desativa a autenticação de dois fatores e encerra a sessão de todos.',
    ],
    open: ['Open Tuff', 'Ouvrir Tuff', 'Abrir o Tuff'],
  },
  /* A way to sign in added or removed — `auth/address.ts`. `name` is the
     provider's; `who` the provider with the account there, `Google (ana@…)`. */
  wayIn: {
    addedSubject: [
      (name: string) => `${name} can now sign in to your Tuff account`,
      (name: string) => `${name} peut maintenant vous connecter à votre compte Tuff`,
      (name: string) => `Agora é possível entrar na sua conta do Tuff com ${name}`,
    ],
    removedSubject: [
      (name: string) => `${name} was removed from your Tuff account`,
      (name: string) => `${name} a été retiré de votre compte Tuff`,
      (name: string) => `${name} foi removido da sua conta do Tuff`,
    ],
    added: [
      (who: string) => `${who} was added as a way to sign in to your Tuff account.`,
      (who: string) => `${who} a été ajouté comme moyen de connexion à votre compte Tuff.`,
      (who: string) => `${who} agora é uma forma de entrar na sua conta do Tuff.`,
    ],
    removed: [
      (who: string) => `${who} can no longer sign in to your Tuff account.`,
      (who: string) => `${who} ne peut plus vous connecter à votre compte Tuff.`,
      (who: string) => `Não é mais possível entrar na sua conta do Tuff com ${who}.`,
    ],
    then: [
      'If this wasn’t you, change your password and sign out your other devices from your account settings.',
      'Si ce n’était pas vous, changez votre mot de passe et déconnectez vos autres appareils depuis les paramètres de votre compte.',
      'Se não foi você, altere sua senha e encerre a sessão nos seus outros dispositivos nas configurações da sua conta.',
    ],
    open: ['Open Tuff', 'Ouvrir Tuff', 'Abrir o Tuff'],
  },
  /* A change of address to one that has an account already, told to that account — `auth/address.ts`. */
  emailTaken: {
    subject: [
      'Someone tried to use this email for another Tuff account',
      'Quelqu’un a essayé d’utiliser cette adresse pour un autre compte Tuff',
      'Alguém tentou usar este e-mail em outra conta do Tuff',
    ],
    what: [
      'Someone asked to change the email of a Tuff account to this address. This address already has an account, so nothing changed.',
      'Quelqu’un a demandé à remplacer l’adresse e-mail d’un compte Tuff par celle-ci. Un compte existe déjà avec cette adresse, donc rien n’a changé.',
      'Alguém pediu para mudar o e-mail de uma conta do Tuff para este endereço. Este endereço já tem uma conta, então nada mudou.',
    ],
    then: [
      'If you meant to use this address, sign in with it instead. If this wasn’t you, you don’t need to do anything.',
      'Si vous vouliez utiliser cette adresse, connectez-vous plutôt avec elle. Si ce n’était pas vous, vous n’avez rien à faire.',
      'Se você queria usar este endereço, entre com ele. Se não foi você, não é preciso fazer nada.',
    ],
    signIn: ['Sign in', 'Se connecter', 'Entrar'],
  },
  /* The link to a new address — `auth/address.ts`. */
  emailConfirm: {
    subject: ['Confirm your new email for Tuff', 'Confirmez votre nouvelle adresse e-mail pour Tuff', 'Confirme seu novo e-mail no Tuff'],
    what: [
      'Someone asked to change the email of a Tuff account to this address.',
      'Quelqu’un a demandé à remplacer l’adresse e-mail d’un compte Tuff par celle-ci.',
      'Alguém pediu para mudar o e-mail de uma conta do Tuff para este endereço.',
    ],
    then: [
      'Confirm the change to sign in with this address from now on. The link expires in 24 hours. If this wasn’t you, ignore this email and nothing will change.',
      'Confirmez le changement pour vous connecter désormais avec cette adresse. Le lien expire dans 24 heures. Si ce n’était pas vous, ignorez cet e-mail et rien ne changera.',
      'Confirme a mudança para entrar com este endereço daqui em diante. O link expira em 24 horas. Se não foi você, ignore este e-mail e nada vai mudar.',
    ],
    /* A review: the account that asked can confirm it, so a
       forwarded letter hands the address over. */
    forward: ['Don’t forward this email to anyone.', 'Ne transférez cet e-mail à personne.', 'Não encaminhe este e-mail para ninguém.'],
    confirm: ['Confirm the new email', 'Confirmer la nouvelle adresse', 'Confirmar o novo e-mail'],
  },
  /* The current address's yes, for an account with nothing to type — `auth/address.ts`. */
  emailApprove: {
    subject: [
      'Approve a new email for your Tuff account',
      'Approuvez une nouvelle adresse e-mail pour votre compte Tuff',
      'Aprove um novo e-mail para sua conta do Tuff',
    ],
    what: [
      (to: string) => `Someone signed in to your Tuff account asked to change its email to ${to}.`,
      (to: string) => `Une personne connectée à votre compte Tuff a demandé à remplacer son adresse e-mail par ${to}.`,
      (to: string) => `Alguém conectado à sua conta do Tuff pediu para mudar o e-mail dela para ${to}.`,
    ],
    then: [
      'If this was you, approve the change and we’ll send a link to the new address to finish. If it wasn’t you, ignore this email and nothing will change. Then go to Account and sign out any devices that aren’t yours.',
      'Si c’était vous, approuvez le changement et nous enverrons un lien à la nouvelle adresse pour terminer. Si ce n’était pas vous, ignorez cet e-mail et rien ne changera. Allez ensuite dans Compte et déconnectez les appareils qui ne sont pas les vôtres.',
      'Se foi você, aprove a mudança e enviaremos um link para o novo endereço para concluir. Se não foi você, ignore este e-mail e nada vai mudar. Depois, vá em Conta e encerre a sessão em qualquer dispositivo que não seja seu.',
    ],
    approve: ['Approve the change', 'Approuver le changement', 'Aprovar a mudança'],
  },
  /* Told to the old address once the change is made — `auth/address.ts`.
     `thenSupport` with the service's address, `thenOwner` on a server of one's own. */
  emailChanged: {
    subject: ['Your Tuff email was changed', 'L’adresse e-mail de votre compte Tuff a été modifiée', 'O e-mail do seu Tuff foi alterado'],
    what: [
      (masked: string) => `The email for your Tuff account was changed to ${masked}.`,
      (masked: string) => `L’adresse e-mail de votre compte Tuff a été remplacée par ${masked}.`,
      (masked: string) => `O e-mail da sua conta do Tuff foi alterado para ${masked}.`,
    ],
    thenSupport: [
      (support: string) =>
        `If this was you, you don’t need to do anything. If it wasn’t, email ${support} from this address and we’ll change it back.`,
      (support: string) =>
        `Si c’était vous, vous n’avez rien à faire. Sinon, écrivez à ${support} depuis cette adresse et nous rétablirons l’ancienne.`,
      (support: string) =>
        `Se foi você, não é preciso fazer nada. Se não foi, escreva para ${support} a partir deste endereço e vamos desfazer a mudança.`,
    ],
    thenOwner: [
      'If this was you, you don’t need to do anything. If it wasn’t, tell the owner of this server.',
      'Si c’était vous, vous n’avez rien à faire. Sinon, prévenez le propriétaire de ce serveur.',
      'Se foi você, não é preciso fazer nada. Se não foi, avise o proprietário deste servidor.',
    ],
    signIn: ['Sign in', 'Se connecter', 'Entrar'],
  },
  /* Told to the new address once it signs in to an account — `auth/address.ts`. */
  emailNowSignsIn: {
    subject: [
      'This email now signs in to a Tuff account',
      'Cette adresse e-mail permet maintenant de se connecter à un compte Tuff',
      'Este e-mail agora entra em uma conta do Tuff',
    ],
    what: [
      (name: string) => `This address now signs in to the Tuff account ${name}.`,
      (name: string) => `Cette adresse permet maintenant de se connecter au compte Tuff ${name}.`,
      (name: string) => `Este endereço agora entra na conta do Tuff ${name}.`,
    ],
    thenSupport: [
      (support: string) => `If this wasn’t you, don’t use that account, and email ${support} from this address.`,
      (support: string) => `Si ce n’était pas vous, n’utilisez pas ce compte, et écrivez à ${support} depuis cette adresse.`,
      (support: string) => `Se não foi você, não use essa conta e escreva para ${support} a partir deste endereço.`,
    ],
    thenOwner: [
      'If this wasn’t you, don’t use that account, and tell the owner of this server.',
      'Si ce n’était pas vous, n’utilisez pas ce compte, et prévenez le propriétaire de ce serveur.',
      'Se não foi você, não use essa conta e avise o proprietário deste servidor.',
    ],
    signIn: ['Sign in', 'Se connecter', 'Entrar'],
  },
  /* The password changed from Account — `http/password.ts`. */
  passwordChanged: {
    subject: ['Your Tuff password was changed', 'Le mot de passe de votre compte Tuff a été modifié', 'A senha do seu Tuff foi alterada'],
    what: [
      'The password for your Tuff account was just changed, and your other devices were signed out.',
      'Le mot de passe de votre compte Tuff vient d’être modifié, et vos autres appareils ont été déconnectés.',
      'A senha da sua conta do Tuff acabou de ser alterada, e a sessão foi encerrada nos seus outros dispositivos.',
    ],
    then: [
      'If this wasn’t you, reset your password now and check the devices under Account.',
      'Si ce n’était pas vous, réinitialisez votre mot de passe maintenant et vérifiez les appareils dans Compte.',
      'Se não foi você, redefina sua senha agora e confira os dispositivos em Conta.',
    ],
    reset: ['Reset password', 'Réinitialiser le mot de passe', 'Redefinir senha'],
  },
  /* Signing up with an address that has a confirmed account — `http/access.ts`. */
  alreadyHere: {
    subject: ['You already have a Tuff account', 'Vous avez déjà un compte Tuff', 'Você já tem uma conta do Tuff'],
    what: [
      'Someone tried to sign up for Tuff with this email address, but it already has an account.',
      'Quelqu’un a essayé de s’inscrire à Tuff avec cette adresse e-mail, mais un compte existe déjà.',
      'Alguém tentou criar uma conta no Tuff com este e-mail, mas ele já tem uma conta.',
    ],
    how: [
      (origin: string) => `Sign in with this address. If you’ve forgotten your password, set a new one at ${origin}/forgot.`,
      (origin: string) =>
        `Connectez-vous avec cette adresse. Si vous avez oublié votre mot de passe, choisissez-en un nouveau sur ${origin}/forgot.`,
      (origin: string) => `Entre com este endereço. Se você esqueceu sua senha, defina uma nova em ${origin}/forgot.`,
    ],
    then: [
      'If this wasn’t you, nothing has changed and you don’t need to do anything.',
      'Si ce n’était pas vous, rien n’a changé et vous n’avez rien à faire.',
      'Se não foi você, nada mudou e não é preciso fazer nada.',
    ],
    signIn: ['Sign in', 'Se connecter', 'Entrar'],
  },
  /* Confirming an address and choosing its password in one step — `http/access.ts`. */
  choosePassword: {
    subject: ['Confirm your email for Tuff', 'Confirmez votre adresse e-mail pour Tuff', 'Confirme seu e-mail no Tuff'],
    what: [
      'Welcome to Tuff. Confirm your email and choose a password to finish signing up.',
      'Bienvenue sur Tuff. Confirmez votre adresse e-mail et choisissez un mot de passe pour terminer votre inscription.',
      'Boas-vindas ao Tuff. Confirme seu e-mail e escolha uma senha para concluir o cadastro.',
    ],
    then: [
      'The link expires in 24 hours. If you didn’t sign up for Tuff, ignore this email. Nothing happens until the link is used.',
      'Le lien expire dans 24 heures. Si vous ne vous êtes pas inscrit à Tuff, ignorez cet e-mail. Rien ne se passe tant que le lien n’est pas utilisé.',
      'O link expira em 24 horas. Se você não criou uma conta no Tuff, ignore este e-mail. Nada acontece até o link ser usado.',
    ],
    confirm: ['Choose a password', 'Choisir un mot de passe', 'Escolher uma senha'],
  },
  /* A reset link — `http/access.ts`. */
  resetLink: {
    subject: ['Set a new password for Tuff', 'Choisissez un nouveau mot de passe pour Tuff', 'Defina uma nova senha para o Tuff'],
    what: [
      'Someone asked to set a new password for your Tuff account.',
      'Quelqu’un a demandé à changer le mot de passe de votre compte Tuff.',
      'Alguém pediu para definir uma nova senha para sua conta do Tuff.',
    ],
    then: [
      'The link expires in 1 hour and can only be used once. If this wasn’t you, ignore this email and nothing will change.',
      'Le lien expire dans 1 heure et ne peut servir qu’une fois. Si ce n’était pas vous, ignorez cet e-mail et rien ne changera.',
      'O link expira em 1 hora e só pode ser usado uma vez. Se não foi você, ignore este e-mail e nada vai mudar.',
    ],
    set: ['Set a new password', 'Choisir un nouveau mot de passe', 'Definir uma nova senha'],
  },
  /* Told after a reset — `http/access.ts`: `reset` over a password it had, `set` the first. */
  passwordReset: {
    subject: [
      'Your Tuff password was reset',
      'Le mot de passe de votre compte Tuff a été réinitialisé',
      'A senha do seu Tuff foi redefinida',
    ],
    reset: [
      'The password for your Tuff account was just reset. Every device was signed out, and tokens for connected tools were revoked.',
      'Le mot de passe de votre compte Tuff vient d’être réinitialisé. Tous les appareils ont été déconnectés, et les jetons des outils connectés ont été révoqués.',
      'A senha da sua conta do Tuff acabou de ser redefinida. A sessão foi encerrada em todos os dispositivos, e os tokens das ferramentas conectadas foram revogados.',
    ],
    set: [
      'A password was just set for your Tuff account. Every device was signed out.',
      'Un mot de passe vient d’être défini pour votre compte Tuff. Tous les appareils ont été déconnectés.',
      'Uma senha acabou de ser definida para sua conta do Tuff. A sessão foi encerrada em todos os dispositivos.',
    ],
    thenSupport: [
      (support: string) => `If this wasn’t you, reset your password again and email ${support}.`,
      (support: string) => `Si ce n’était pas vous, réinitialisez de nouveau votre mot de passe et écrivez à ${support}.`,
      (support: string) => `Se não foi você, redefina sua senha de novo e escreva para ${support}.`,
    ],
    thenOwner: [
      'If this wasn’t you, reset your password again and tell the owner of this server.',
      'Si ce n’était pas vous, réinitialisez de nouveau votre mot de passe et prévenez le propriétaire de ce serveur.',
      'Se não foi você, redefina sua senha de novo e avise o proprietário deste servidor.',
    ],
    again: ['Reset password', 'Réinitialiser le mot de passe', 'Redefinir senha'],
  },
  /* The setup screen's test letter — `http/setup.ts`. */
  setupTest: {
    subject: ['A test email from Tuff', 'Un e-mail de test de Tuff', 'Um e-mail de teste do Tuff'],
    line: [
      'Email from your Tuff server works. You sent this from the setup screen.',
      'L’envoi d’e-mails de votre serveur Tuff fonctionne. Vous l’avez envoyé depuis l’écran de configuration.',
      'O envio de e-mails do seu servidor Tuff funciona. Você enviou este e-mail pela tela de configuração.',
    ],
    open: ['Open Tuff', 'Ouvrir Tuff', 'Abrir o Tuff'],
  },
  /* Server settings' test letter — `http/instance.ts`. */
  instanceTest: {
    subject: ['A test letter from Tuff', 'Un e-mail de test de Tuff', 'Um e-mail de teste do Tuff'],
    line: [
      'Mail from your Tuff server works. You asked for this letter in Server settings.',
      'L’envoi d’e-mails de votre serveur Tuff fonctionne. Vous avez demandé cet e-mail depuis les paramètres du serveur.',
      'O envio de e-mails do seu servidor Tuff funciona. Você pediu este e-mail nas configurações do servidor.',
    ],
    open: ['Open Tuff', 'Ouvrir Tuff', 'Abrir o Tuff'],
  },
  /* A workspace handed over, to both owners — `http/ownership.ts`. `took`
     is the core's; the service says the plan as well (`edition.planMail`). */
  handOver: {
    open: ['Open Tuff', 'Ouvrir Tuff', 'Abrir o Tuff'],
    yours: ['your workspace', 'votre espace de travail', 'seu espaço de trabalho'],
    them: ['them', 'cette personne', 'essa pessoa'],
    gaveSubject: [
      'You handed over a workspace on Tuff',
      'Vous avez transféré un espace de travail sur Tuff',
      'Você transferiu um espaço de trabalho no Tuff',
    ],
    gave: [
      (who: string, where: string) => `You made ${who} the owner of “${where}”. You’re a member now, on every project you could open.`,
      (who: string, where: string) =>
        `Vous avez fait de ${who} le propriétaire de « ${where} ». Vous êtes désormais membre, sur tous les projets que vous pouviez ouvrir.`,
      (who: string, where: string) =>
        `Você tornou ${who} proprietário de “${where}”. Agora você é membro, em todos os projetos que podia abrir.`,
    ],
    gaveThen: [
      'If this wasn’t you, ask them to hand it back and change your password.',
      'Si ce n’était pas vous, demandez-lui de vous le rendre et changez votre mot de passe.',
      'Se não foi você, peça a essa pessoa que devolva o espaço de trabalho e altere sua senha.',
    ],
    tookSubject: [
      'You’re the owner of a workspace on Tuff',
      'Vous êtes propriétaire d’un espace de travail sur Tuff',
      'Você é proprietário de um espaço de trabalho no Tuff',
    ],
    took: [
      (where: string) => `You’re now the owner of “${where}”: its people and every project in it.`,
      (where: string) => `Vous êtes désormais propriétaire de « ${where} » : ses membres et tous ses projets.`,
      (where: string) => `Agora você é proprietário de “${where}”: das pessoas e de todos os projetos dele.`,
    ],
  },
  /* A workspace deleted, to everybody in it — `http/ownership.ts`. `mine`
     is the core's; the service says the plan as well (`edition.planMail`). */
  workspaceDeleted: {
    open: ['Open Tuff', 'Ouvrir Tuff', 'Abrir o Tuff'],
    subject: [
      'A workspace was deleted on Tuff',
      'Un espace de travail a été supprimé sur Tuff',
      'Um espaço de trabalho foi excluído no Tuff',
    ],
    mineSubject: [
      'You deleted a workspace on Tuff',
      'Vous avez supprimé un espace de travail sur Tuff',
      'Você excluiu um espaço de trabalho no Tuff',
    ],
    gone: [
      (place: string, by: string | null) =>
        by
          ? `${by} deleted the workspace “${place}”. Its projects, tasks, chats and files are gone with it.`
          : `The workspace “${place}” was deleted. Its projects, tasks, chats and files are gone with it.`,
      (place: string, by: string | null) =>
        by
          ? `${by} a supprimé l’espace de travail « ${place} ». Ses projets, tâches, discussions et fichiers ont disparu avec lui.`
          : `L’espace de travail « ${place} » a été supprimé. Ses projets, tâches, discussions et fichiers ont disparu avec lui.`,
      (place: string, by: string | null) =>
        by
          ? `${by} excluiu o espaço de trabalho “${place}”. Os projetos, tarefas, conversas e arquivos dele foram excluídos junto.`
          : `O espaço de trabalho “${place}” foi excluído. Os projetos, tarefas, conversas e arquivos dele foram excluídos junto.`,
    ],
    yoursStay: [
      'Your account, and any other workspace you’re in, are untouched.',
      'Votre compte et vos autres espaces de travail ne sont pas touchés.',
      'Sua conta e os outros espaços de trabalho de que você participa não foram afetados.',
    ],
    mine: [
      (place: string) => `You deleted the workspace “${place}”. Everybody in it has been told.`,
      (place: string) => `Vous avez supprimé l’espace de travail « ${place} ». Tous ses membres ont été prévenus.`,
      (place: string) => `Você excluiu o espaço de trabalho “${place}”. Todos os membros foram avisados.`,
    ],
    /* The service's own address, or on your own server its owner, who
       can bring it back before the clear-out — whose days are theirs
       to set (`PURGE_AFTER_DAYS`), so no number is promised there. */
    backSupport: [
      (support: string) =>
        `We keep it for 30 days. To bring it back, write to ${support}. If this wasn’t you, write to us now and change your password.`,
      (support: string) =>
        `Nous le gardons 30 jours. Pour le récupérer, écrivez à ${support}. Si ce n’était pas vous, écrivez-nous tout de suite et changez votre mot de passe.`,
      (support: string) =>
        `Ficamos com ele por 30 dias. Para recuperá-lo, escreva para ${support}. Se não foi você, escreva para nós agora e altere sua senha.`,
    ],
    backOwner: [
      'It isn’t gone for good straight away. To bring it back, ask the owner of this server. If this wasn’t you, tell them now and change your password.',
      'Il n’est pas supprimé définitivement tout de suite. Pour le récupérer, demandez au propriétaire de ce serveur. Si ce n’était pas vous, prévenez-le tout de suite et changez votre mot de passe.',
      'Ele não é excluído permanentemente de imediato. Para recuperá-lo, peça ao proprietário deste servidor. Se não foi você, avise-o agora e altere sua senha.',
    ],
  },
  /* A device's test push — `http/push.ts`. */
  testPush: {
    reach: [
      'Notifications reach this device.',
      'Les notifications arrivent sur cet appareil.',
      'As notificações chegam a este dispositivo.',
    ],
  },
  /* For somebody with no name — `notify.ts`'s `doer`. */
  someone: {
    somebody: ['Somebody', 'Quelqu’un', 'Alguém'],
  },
  lines: {
    commented: [(who: string) => `${who} commented`, (who: string) => `${who} a commenté`, (who: string) => `${who} comentou`],
    addedYou: [(who: string) => `${who} added you`, (who: string) => `${who} vous a ajouté`, (who: string) => `${who} adicionou você`],
    /* Chosen for a document. */
    sharedYou: [
      (who: string) => `${who} shared a document with you`,
      (who: string) => `${who} a partagé un document avec vous`,
      (who: string) => `${who} compartilhou um documento com você`,
    ],
    posted: [
      (who: string) => `${who} posted`,
      (who: string) => `${who} a publié une annonce`,
      (who: string) => `${who} publicou um comunicado`,
    ],
    replied: [
      (who: string) => `${who} replied in a thread`,
      (who: string) => `${who} a répondu dans un fil de discussion`,
      (who: string) => `${who} respondeu em um tópico`,
    ],
    gaveYou: [
      (who: string) => `${who} gave it to you`,
      (who: string) => `${who} vous l’a attribuée`,
      (who: string) => `${who} atribuiu a tarefa a você`,
    ],
    /* A task an incoming webhook made and gave its list's agent — the hook
         by its name and tool, `Errors (Sentry)`. */
    hookGaveYou: [
      (hook: string) => `Webhook ${hook} gave it to you`,
      (hook: string) => `Le webhook ${hook} vous l’a attribuée`,
      (hook: string) => `O webhook ${hook} atribuiu a tarefa a você`,
    ],
    finished: [(who: string) => `${who} finished it`, (who: string) => `${who} l’a terminée`, (who: string) => `${who} concluiu a tarefa`],
    reopened: [(who: string) => `${who} reopened it`, (who: string) => `${who} l’a rouverte`, (who: string) => `${who} reabriu a tarefa`],
    moved: [
      (who: string, list: string) => `${who} moved it to ${list}`,
      (who: string, list: string) => `${who} l’a déplacée dans ${list}`,
      (who: string, list: string) => `${who} moveu a tarefa para ${list}`,
    ],
    gave: [
      (who: string, to: string) => `${who} gave it to ${to}`,
      (who: string, to: string) => `${who} l’a attribuée à ${to}`,
      (who: string, to: string) => `${who} atribuiu a tarefa a ${to}`,
    ],
    tookOff: [
      (who: string, off: string | null) => `${who} took ${off ?? 'the assignee'} off it`,
      (who: string, off: string | null) => (off ? `${who} a retiré ${off} de la tâche` : `${who} a retiré le responsable`),
      (who: string, off: string | null) => (off ? `${who} removeu ${off} da tarefa` : `${who} removeu o responsável`),
    ],
    dated: [
      (who: string, day: string) => `${who} set the due date to ${day}`,
      (who: string, day: string) => `${who} a fixé l’échéance au ${day}`,
      (who: string, day: string) => `${who} definiu o prazo para ${day}`,
    ],
    undated: [
      (who: string) => `${who} took the due date off`,
      (who: string) => `${who} a retiré l’échéance`,
      (who: string) => `${who} removeu o prazo`,
    ],
    wrote: [
      (who: string) => `${who} wrote in the description`,
      (who: string) => `${who} a écrit dans la description`,
      (who: string) => `${who} escreveu na descrição`,
    ],
    dueTomorrow: ['Due tomorrow', 'Échéance demain', 'Prazo amanhã'],
    overdue: [
      (day: string) => `Overdue since ${day}`,
      (day: string) => `En retard depuis le ${day}`,
      (day: string) => `Atrasada desde ${day}`,
    ],
    reminder: ['Reminder', 'Rappel', 'Lembrete'],
    /* No room and no words — the room
         may be one the person can no longer read the name of. */
    unsent: ['A scheduled message wasn’t sent', 'Un message programmé n’a pas été envoyé', 'Uma mensagem agendada não foi enviada'],
    /* The handles, never a title, so a lock
         screen says no more than the inbox's subject does. */
    unblocked: [
      (done: string, task: string) => `${done} is done — you can start ${task}`,
      (done: string, task: string) => `${done} est terminée — vous pouvez commencer ${task}`,
      (done: string, task: string) => `${done} foi concluída — você pode começar ${task}`,
    ],
    /* The environment, GitHub's word for
         where it went, and never the pull request's title. */
    deployFailed: [
      (environment: string) => `Deploy to ${environment} failed`,
      (environment: string) => `Échec du déploiement sur ${environment}`,
      (environment: string) => `Falha no deploy para ${environment}`,
    ],
    /* What an agent woken by it is told: no environment, which is
         GitHub's text and nobody here wrote. */
    deployFailedAgent: ['A deploy of this task failed', 'Un déploiement de cette tâche a échoué', 'Um deploy desta tarefa falhou'],
    /* Never the question itself: a push
         puts the line on a lock screen. */
    asked: [
      (who: string) => `${who} asked a question`,
      (who: string) => `${who} a posé une question`,
      (who: string) => `${who} fez uma pergunta`,
    ],
    askedYou: [
      (who: string) => `${who} asked you a question`,
      (who: string) => `${who} vous pose une question`,
      (who: string) => `${who} fez uma pergunta para você`,
    ],
    answered: [
      (who: string) => `${who} answered your question`,
      (who: string) => `${who} a répondu à votre question`,
      (who: string) => `${who} respondeu à sua pergunta`,
    ],
    /* Never what it asks to do, for the same reason. */
    askedApproval: [
      (who: string, what: string) => `${who} asked for approval: ${what}`,
      (who: string, what: string) => `${who} a demandé une autorisation : ${what}`,
      (who: string, what: string) => `${who} pediu uma aprovação: ${what}`,
    ],
    asksYouToApprove: [
      (who: string, what: string) => `${who} asks for your approval: ${what}`,
      (who: string, what: string) => `${who} vous demande votre autorisation : ${what}`,
      (who: string, what: string) => `${who} pede sua aprovação: ${what}`,
    ],
    /* What an approval of a kind the runner holds lets the agent do — the
         server's words, never the agent's; any other kind is its key. */
    approvalGitPush: [
      'lets it push to the remote, once',
      'lui permet de pousser vers le dépôt distant, une fois',
      'permite que ele faça push para o remoto, uma vez',
    ],
    approvalBranchDelete: [
      'lets it delete a branch on the remote, once',
      'lui permet de supprimer une branche distante, une fois',
      'permite que ele exclua um branch no remoto, uma vez',
    ],
    approvalGithubMerge: [
      'lets it merge a pull request, once',
      'lui permet de fusionner une pull request, une fois',
      'permite que ele faça o merge de um pull request, uma vez',
    ],
    handedOff: [
      'Agents handed this back and forth 3 times. Take a look.',
      'Des agents se sont passé ceci 3 fois de suite. Jetez-y un œil.',
      'Agentes passaram isto de um para o outro 3 vezes. Dê uma olhada.',
    ],
    /* An event's participants. Never its name:
         a push puts the line on a lock screen, and the title says it. */
    addedToEvent: [
      (who: string) => `${who} added you to an event`,
      (who: string) => `${who} vous a ajouté à un événement`,
      (who: string) => `${who} adicionou você a um evento`,
    ],
    movedEvent: [
      (who: string, day: string) => (day ? `${who} moved an event to ${day}` : `${who} moved an event`),
      (who: string, day: string) => (day ? `${who} a déplacé un événement au ${day}` : `${who} a déplacé un événement`),
      (who: string, day: string) => (day ? `${who} moveu um evento para ${day}` : `${who} moveu um evento`),
    ],
    cancelledEvent: [
      (who: string) => `${who} cancelled an event`,
      (who: string) => `${who} a annulé un événement`,
      (who: string) => `${who} cancelou um evento`,
    ],
    /* Its link changed — the security review of 2 December 2026: where
         everybody joins is not changed without a word to them. */
    linkedEvent: [
      (who: string) => `${who} changed the link of an event`,
      (who: string) => `${who} a modifié le lien d’un événement`,
      (who: string) => `${who} alterou o link de um evento`,
    ],
    /* Before it starts.
         Never its name either: the title says it. French from
         Google Agenda's and Apple's. */
    startsNow: ['Starts now', 'Commence maintenant', 'Começa agora'],
    startsInMinutes: [
      (n: number) => (n === 1 ? 'Starts in 1 minute' : `Starts in ${n} minutes`),
      (n: number) => (n === 1 ? 'Commence dans 1 minute' : `Commence dans ${n} minutes`),
      (n: number) => (n === 1 ? 'Começa em 1 minuto' : `Começa em ${n} minutos`),
    ],
    startsInHours: [
      (n: number) => (n === 1 ? 'Starts in 1 hour' : `Starts in ${n} hours`),
      (n: number) => (n === 1 ? 'Commence dans 1 heure' : `Commence dans ${n} heures`),
      (n: number) => (n === 1 ? 'Começa em 1 hora' : `Começa em ${n} horas`),
    ],
    tomorrowAt: [(time: string) => `Tomorrow at ${time}`, (time: string) => `Demain à ${time}`, (time: string) => `Amanhã às ${time}`],
    today: ['Today', 'Aujourd’hui', 'Hoje'],
    tomorrow: ['Tomorrow', 'Demain', 'Amanhã'],
    /* A task's time came, to the agent it wakes.
         An agent reads it; nobody's phone does. */
    scheduledRun: ['It’s time for its scheduled run', 'C’est l’heure de son exécution programmée', 'Chegou a hora da execução agendada'],
    handoffCap: [
      'Agents handed work to each other 60 times in the last hour, so they were paused. Take a look.',
      'Des agents se sont passé du travail 60 fois en une heure, ils ont donc été mis en pause. Jetez-y un œil.',
      'Agentes passaram trabalho uns para os outros 60 vezes na última hora, então foram pausados. Dê uma olhada.',
    ],
    /* A project's AI budget. The project's
         name is the push's title; the line says the rest. */
    aiBudgetWarned: [
      '80% of this month’s AI budget is used',
      '80 % du budget IA du mois est utilisé',
      '80% do orçamento de IA deste mês foi usado',
    ],
    aiBudgetReached: [
      'This month’s AI budget is used up. Agents won’t start new runs until it’s raised or the month ends.',
      'Le budget IA du mois est épuisé. Les agents ne lanceront plus d’exécutions avant qu’il soit augmenté ou que le mois se termine.',
      'O orçamento de IA deste mês acabou. Os agentes não vão começar novas execuções até que ele seja aumentado ou o mês termine.',
    ],
  },
  why: {
    mentioned: ['Mentioned you', 'Vous a mentionné', 'Mencionou você'],
    assigned: ['Assigned to you', 'Vous a été attribuée', 'Atribuída a você'],
    subscribed: ['New activity', 'Nouvelle activité', 'Nova atividade'],
    messaged: ['Sent you a message', 'Vous a envoyé un message', 'Enviou uma mensagem para você'],
    joined: ['Accepted your invitation', 'A accepté votre invitation', 'Aceitou seu convite'],
    posted: ['New announcement', 'Nouvelle annonce', 'Novo comunicado'],
    replied: ['Replied in a thread', 'A répondu dans un fil de discussion', 'Respondeu em um tópico'],
    due: ['Due soon', 'Échéance proche', 'Prazo próximo'],
    added: ['Added you to a project', 'Vous a ajouté à un projet', 'Adicionou você a um projeto'],
    shared: ['Shared a document with you', 'A partagé un document avec vous', 'Compartilhou um documento com você'],
    reminder: ['Reminder', 'Rappel', 'Lembrete'],
    unblocked: ['Ready to start', 'Prête à commencer', 'Pronta para começar'],
    asked: ['Asked you a question', 'Vous pose une question', 'Fez uma pergunta para você'],
    unsent: ['Message not sent', 'Message non envoyé', 'Mensagem não enviada'],
    deploy_failed: ['Deploy failed', 'Échec du déploiement', 'Falha no deploy'],
    signed_in: ['New sign-in', 'Nouvelle connexion', 'Novo login'],
    /* What stands in for a title there is none of. */
    aMessage: ['A message', 'Un message', 'Uma mensagem'],
    something: ['Something', 'Sans titre', 'Sem título'],
  },
  signIn: {
    newSignIn: ['New sign-in', 'Nouvelle connexion', 'Novo login'],
    unknownDevice: ['Unknown device', 'Appareil inconnu', 'Dispositivo desconhecido'],
    app: ['Tuff app', 'App Tuff', 'App do Tuff'],
    on: [
      (browser: string, system: string) => `${browser} on ${system}`,
      (browser: string, system: string) => `${browser} sur ${system}`,
      (browser: string, system: string) => `${browser} no ${system}`,
    ],
    subject: ['New sign-in to your Tuff account', 'Nouvelle connexion à votre compte Tuff', 'Novo login na sua conta do Tuff'],
    what: [
      (where: string, when: string) => `Your Tuff account was signed in on ${where}, ${when}.`,
      (where: string, when: string) => `Votre compte Tuff a été connecté sur ${where}, ${when}.`,
      (where: string, when: string) => `Sua conta do Tuff foi acessada em ${where}, ${when}.`,
    ],
    then: [
      'If this was you, there’s nothing to do. If it wasn’t, sign out of that device in Account and change your password.',
      'Si c’était vous, vous n’avez rien à faire. Sinon, déconnectez cet appareil dans Compte et changez votre mot de passe.',
      'Se foi você, não precisa fazer nada. Se não foi, encerre a sessão nesse dispositivo em Conta e altere sua senha.',
    ],
    review: ['Review devices', 'Voir les appareils', 'Ver dispositivos'],
  },
  digest: {
    subject: [
      (n: number) => (n === 1 ? 'One thing is waiting for you on Tuff' : `${n} things are waiting for you on Tuff`),
      (n: number) => (one(n, 'fr') ? 'Un élément vous attend sur Tuff' : `${n} éléments vous attendent sur Tuff`),
      (n: number) => (one(n, 'pt') ? 'Um item está esperando por você no Tuff' : `${n} itens estão esperando por você no Tuff`),
    ],
    /* A workspace's name is never in a subject: it is what anybody who
         wanted to look like somebody else would choose. */
    subjectBranded: [
      (n: number) => (n === 1 ? 'One thing is waiting for you' : `${n} things are waiting for you`),
      (n: number) => (one(n, 'fr') ? 'Un élément vous attend' : `${n} éléments vous attendent`),
      (n: number) => (one(n, 'pt') ? 'Um item está esperando por você' : `${n} itens estão esperando por você`),
    ],
    hi: [
      (name: string) => `Hi ${name}, this is what you haven’t read yet.`,
      (name: string) => `Bonjour ${name}, voici ce que vous n’avez pas encore lu.`,
      (name: string) => `Olá, ${name}, isto é o que você ainda não leu.`,
    ],
    more: [
      (n: number, where: string) => `And ${n} more in ${where}.`,
      (n: number, where: string) => `Et ${n} de plus dans ${where}.`,
      (n: number, where: string) => `E mais ${n} em ${where}.`,
    ],
    stop: ['Stop these emails', 'Ne plus recevoir ces e-mails', 'Parar de receber estes e-mails'],
    colon: [':', ' :', ':'],
    daily: [
      'One email a day, for what you haven’t read.',
      'Un e-mail par jour, pour ce que vous n’avez pas lu.',
      'Um e-mail por dia com o que você ainda não leu.',
    ],
  },
  invite: {
    /* A person's note, not an announcement: "You're invited" is how
           a sale opens, and Gmail reads the subject too. */
    subject: [
      'Invitation to join a workspace on Tuff',
      'Invitation à rejoindre un espace de travail sur Tuff',
      'Convite para participar de um espaço de trabalho no Tuff',
    ],
    /* A branded workspace's: the same, with nobody's name — the
         workspace's least of all, which is what a stranger would type
         to look like somebody else. */
    subjectBranded: [
      'Invitation to join a workspace',
      'Invitation à rejoindre un espace de travail',
      'Convite para participar de um espaço de trabalho',
    ],
    someone: ['Someone', 'Quelqu’un', 'Alguém'],
    theirs: ['their workspace', 'son espace de travail', 'o espaço de trabalho dele'],
    invited: [
      (sender: string, ws: string) => `${sender} invited you to join “${ws}” on Tuff.`,
      (sender: string, ws: string) => `${sender} vous invite à rejoindre « ${ws} » sur Tuff.`,
      (sender: string, ws: string) => `${sender} convidou você para participar de “${ws}” no Tuff.`,
    ],
    invitedBranded: [
      (sender: string, ws: string) => `${sender} invited you to join “${ws}”.`,
      (sender: string, ws: string) => `${sender} vous invite à rejoindre « ${ws} ».`,
      (sender: string, ws: string) => `${sender} convidou você para participar de “${ws}”.`,
    ],
    project: [
      (names: string[]) =>
        names.length === 1
          ? `You’ll have access to the project “${names[0]}”.`
          : `You’ll have access to these projects: ${names.map((n) => `“${n}”`).join(', ')}.`,
      (names: string[]) =>
        names.length === 1
          ? `Vous aurez accès au projet « ${names[0]} ».`
          : `Vous aurez accès à ces projets : ${names.map((n) => `« ${n} »`).join(', ')}.`,
      (names: string[]) =>
        names.length === 1
          ? `Você terá acesso ao projeto “${names[0]}”.`
          : `Você terá acesso a estes projetos: ${names.map((n) => `“${n}”`).join(', ')}.`,
    ],
    expires: [
      (n: number) => `The invitation expires in ${n} ${n === 1 ? 'day' : 'days'}.`,
      (n: number) => `L’invitation expire dans ${n} ${one(n, 'fr') ? 'jour' : 'jours'}.`,
      (n: number) => `O convite expira em ${n} ${one(n, 'pt') ? 'dia' : 'dias'}.`,
    ],
    join: ['Accept the invitation', 'Accepter l’invitation', 'Aceitar o convite'],
    /* A branded invitation's foot: the product it was sent with, so a
         letter that opens a password form under a stranger's uploaded logo
         always says whose form it is. */
    sentWith: ['Sent with Tuff.', 'Envoyé avec Tuff.', 'Enviado com o Tuff.'],
  },
  feedback: {
    /* Neutral, and from Tuff: a page's name in the From or the subject
         would let anybody with a page write "PayPal" where an inbox
         puts its trust. The name is in the body only. */
    subject: ['Confirm your request', 'Confirmez votre demande', 'Confirme seu pedido'],
    /* Never what they wrote: a mail from our address carries no text a
         stranger chose. The confirm page shows it, to whoever opens the link. */
    asked: [
      (page: string) => `Someone using this address sent a request on the ${page} feedback page.`,
      (page: string) => `Quelqu’un a envoyé une demande depuis cette adresse sur la page de retours de ${page}.`,
      (page: string) => `Alguém usando este endereço enviou um pedido na página de feedback de ${page}.`,
    ],
    why: [
      'Open the link to see it and confirm it, so the team gets it. The link works for two days.',
      'Ouvrez le lien pour la voir et la confirmer, afin que l’équipe la reçoive. Le lien est valable deux jours.',
      'Abra o link para ver e confirmar o pedido, para que a equipe o receba. O link vale por dois dias.',
    ],
    button: ['Confirm request', 'Confirmer la demande', 'Confirmar pedido'],
    notYou: [
      'If you didn’t ask for this, ignore this email.',
      'Si vous n’avez rien demandé, ignorez cet e-mail.',
      'Se você não pediu isso, ignore este e-mail.',
    ],
  },
  feedbackArrived: {
    line: ['New request from the feedback page', 'Nouvelle demande depuis la page de retours', 'Novo pedido na página de feedback'],
  },
} as const

type Triple = readonly [unknown, unknown, unknown]
type Picked<G> = { [K in keyof G]: G[K] extends readonly [infer A, unknown, unknown] ? (A extends string ? string : A) : never }

/** A group's words in one language: the first, second or third of each. */
export function pick<G extends Record<string, Triple>>(group: G, language: Language): Picked<G> {
  const i = atOf(language)
  const out: Record<string, unknown> = {}
  for (const k in group) out[k] = group[k]![i]
  return out as Picked<G>
}
