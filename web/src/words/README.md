# The product's words, in every language it speaks

One file a screen, in English. Every other language is a folder beside it
with a file of the same name and the same keys — `docs/specs/languages.md`:

```ts
// web/src/words/tasks.ts
export const TASKS = say('tasks', 'TASKS', {
  noAssignee: 'No assignee',
  dueIn: (n: number) => `Due in ${n} days`,
})

// web/src/words/fr/tasks.ts
import type * as en from '../tasks.js'
import type { Words } from '../../data/words.js'

export const TASKS: Words<typeof en.TASKS> = {
  noAssignee: 'Sans responsable',
  dueIn: (n: number) => `Échéance dans ${n} jours`,
}
```

The English is the product's own and is not changed here. The French is
read against it by us; the Portuguese by
a native speaker before it goes live; every
language after them the same way, `docs/specs/languages.md`. A key left
out or one the English does not have is a build that fails, and
`web/test/languages.test.ts` holds each language to the whole of the
English.

The public site's words (`web/src/cloud/words/`) keep English, French and
Portuguese the old way, `[en, fr, pt]` on one line through `sayOnSite`,
and every other language in a file of its own,
`web/src/cloud/words/<code>/<file>.ts`, laid over the English by `onSite`
(`cloud/words/theirs.ts`) and held to it by
They use this glossary and each
language's way of writing below; a project's lists keep their English
names there, as a new project does for anybody who reads neither French
nor Portuguese.

## The glossary

Taken from what Slack, Asana, Notion, Todoist, Trello, monday.com, Google,
Microsoft and Apple say in their French, Brazilian Portuguese and Spanish
interfaces, so that nothing here reads as a translation. One word for one
thing, everywhere. The Portuguese and Spanish columns were gathered from
those products' help and screens and from memory of them, and wait for a
native speaker's reading (`docs/specs/languages.md`, "Offered, written,
heard"); the rows marked "to be read by the reviewer" are the ones least
sure. A language after these adds its column here before its words.

| English | French | Portuguese (Brazil) | Spanish | Taken from (fr) | Taken from (pt) | Taken from (es) |
| --- | --- | --- | --- | --- | --- | --- |
| Sign in / Sign out | Se connecter / Se déconnecter | Entrar / Sair | Iniciar sesión / Cerrar sesión | Slack, Microsoft | Microsoft, Google | Slack, Google |
| Sign up / Create an account | S’inscrire / Créer un compte | Criar conta · Cadastre-se | Registrarse / Crear una cuenta | Asana, Trello | Asana, Trello | Asana, Trello |
| Password · Forgot your password? | Mot de passe · Mot de passe oublié ? | Senha · Esqueceu a senha? | Contraseña · ¿Has olvidado tu contraseña? | Slack | Google | Google |
| Two-factor authentication | Authentification à deux facteurs | Autenticação de dois fatores | Autenticación en dos pasos | Slack | Slack | Slack, Google |
| Verification code · code | Code de validation · code | Código de verificação · código | Código de verificación · código | Slack | Google, Slack | Google, Slack |
| Recovery codes | Codes de secours | Códigos de backup | Códigos de recuperación | Slack, Google, Notion | Google, Slack | Notion, GitHub |
| Passkey | Clé d’accès | Chave de acesso | Llave de acceso | Google, Apple | Google, Apple | Google, Apple |
| Account · Settings | Compte · Paramètres | Conta · Configurações | Cuenta · Configuración | Slack, Notion | Slack, Notion, Google | Slack, Notion, Google |
| Workspace | Espace de travail | Espaço de trabalho | Espacio de trabajo | Slack, Notion | Slack, Notion | Slack, Notion |
| Owner · Admin · Member · Guest · Client | Propriétaire · Administrateur · Membre · Invité · Client | Proprietário · Administrador · Membro · Convidado · Cliente | Propietario · Administrador · Miembro · Invitado · Cliente | Slack, Notion | Slack, Notion | Slack, Notion |
| People & Agents (the place) | Personnes et agents | Pessoas e agentes | Personas y agentes | Slack's People & user groups | — | — |
| People (a project's) | Personnes | Pessoas | Personas | — | — | — |
| Invite · Invitation | Inviter · Invitation | Convidar · Convite | Invitar · Invitación | Asana | Asana, Slack | Slack, Asana |
| Project · Projects | Projet · Projets | Projeto · Projetos | Proyecto · Proyectos | all | all | all |
| My Tasks | Mes tâches | Minhas tarefas | Mis tareas | Asana | Asana | Asana |
| Task · Sub-task | Tâche · Sous-tâche | Tarefa · Subtarefa | Tarea · Subtarea | Asana, Todoist | Asana, Todoist | Asana |
| Assignee · Assign · Unassigned | Responsable · Attribuer · Non attribuée | Responsável · Atribuir · Sem responsável | Responsable · Asignar · Sin asignar | Asana, Todoist, Microsoft | Asana | Asana |
| Subscribe / Unsubscribe · Subscribed | Suivre / Ne plus suivre · Suivie | Seguir / Deixar de seguir · Seguindo | Seguir / Dejar de seguir · Siguiendo | Slack, Asana | Asana, Slack | Asana, Slack |
| Mention · @everyone | Mention · @tous | Menção · @todos | Mención · @todos | Slack | Slack | Slack |
| List · Board · Column · Card | Liste · Tableau · Colonne · Carte | Lista · Quadro · Coluna · Cartão | Lista · Tablero · Columna · Tarjeta | Trello | Trello | Trello |
| Label | Étiquette | Etiqueta | Etiqueta | Asana, Todoist | Trello, Todoist | Asana, Trello, Todoist |
| Priority | Priorité | Prioridade | Prioridad | Todoist | Todoist | Todoist, Asana |
| Due · Due date · Starts | Échéance · Date d’échéance · Début | Prazo · Data de entrega · Início | Vence · Fecha de vencimiento · Empieza | Microsoft, Asana | Trello, Asana | Trello, Microsoft To Do |
| Done · Finish · Reopen | Terminée · Terminer · Rouvrir | Concluída · Concluir · Reabrir | Completada · Completar · Reabrir | Microsoft, Notion | Asana, Microsoft To Do | Asana, Todoist |
| Overdue | En retard | Atrasada | Vencida | — | — | Trello, Microsoft To Do |
| Repeat · Doesn’t repeat · Every day · Every weekday · Every Friday | Répéter · Ne se répète pas · Tous les jours · Tous les jours ouvrés · Tous les vendredis | Repetir · Não se repete · Todos os dias · Todos os dias úteis · Toda sexta-feira | Repetir · No se repite · Todos los días · Todos los días laborables · Todos los viernes | Google Calendar, Todoist | Google Agenda | Google Calendar |
| Sprint | Sprint | Sprint | Sprint | — | — | Jira, Linear |
| Archive / Unarchive · Restore | Archiver / Désarchiver · Restaurer | Arquivar / Desarquivar · Restaurar | Archivar / Desarchivar · Restaurar | Notion, Gmail | Gmail, Notion | Notion, Gmail |
| Bin · Delete forever | Corbeille · Supprimer définitivement | Lixeira · Excluir permanentemente | Papelera · Eliminar definitivamente | Google Drive, Notion | Google Drive | Google Drive, Notion |
| Notifications · Mark all as read | Notifications · Tout marquer comme lu | Notificações · Marcar tudo como lido | Notificaciones · Marcar todo como leído | Microsoft | Gmail, Microsoft | Gmail, Microsoft |
| Activity | Activité | Atividade | Actividad | Slack, Microsoft | Slack | Slack |
| Chat (the place, every room) | Discussions | Conversas | Conversaciones | — | Slack (its word for channels and DMs together) | Slack |
| Chat (a project's tab) | Discussion | Chat | Chat | — | Microsoft Teams, Google Chat | Microsoft Teams, Google Chat |
| Channel · Direct message | Canal (canaux) · Message direct | Canal (canais) · Mensagem direta | Canal · Mensaje directo | Slack | Slack | Slack |
| Thread · Reply · Replies | Fil de discussion · Répondre · Réponses | Tópico · Responder · Respostas | Hilo · Responder · Respuestas | Slack, Microsoft | to be read by the reviewer | Slack |
| Pin / Unpin | Épingler / Désépingler | Fixar / Desafixar | Fijar / Dejar de fijar | Slack | Slack, WhatsApp | Slack |
| Message · Send | Message · Envoyer | Mensagem · Enviar | Mensaje · Enviar | Slack | Slack | Slack |
| Reaction · Comment | Réaction · Commentaire | Reação · Comentário | Reacción · Comentario | Slack, Notion | Slack, Notion | Slack, Notion |
| Announcements · Announcement · Post (verb) | Annonces · Annonce · Publier | Comunicados · Comunicado · Publicar | Anuncios · Anuncio · Publicar | Microsoft | to be read by the reviewer | Microsoft Teams |
| Files (the tab) · Docs · Images · Uploads · Links (its types) | Fichiers · Documents · Images · Importations · Liens | Arquivos · Documentos · Imagens · Uploads · Links | Archivos · Documentos · Imágenes · Subidas · Enlaces | Google Drive, Slack | Google Drive | Google Drive |
| Recent · My documents · Shared with me | Récents · Mes documents · Partagés avec moi | Recentes · Meus documentos · Compartilhados comigo | Recientes · Mis documentos · Compartidos conmigo | Google Drive | Google Drive | Google Drive |
| Type · All types · Filter (Files' filters) | Type · Tous les types · Filtrer | Tipo · Todos os tipos · Filtrar | Tipo · Todos los tipos · Filtrar | Google Drive | Google Drive | Google Drive |
| Move to… · Moved to Brand | Déplacer vers… · Déplacé vers Brand | Mover para… · Movido para Brand | Mover a… · Movido a Brand | Google Drive | Google Drive | Google Drive |
| Recently Deleted (a project's Files) · 30 days left | Suppressions récentes · Il reste 30 jours | Apagados recentemente · Faltam 30 dias | Eliminados recientemente · Quedan 30 días | Apple (Files, Photos, Notes) | Apple (Arquivos, Fotos, Notas) | Apple |
| Document · Folder · File · Link | Document · Dossier · Fichier · Lien | Documento · Pasta · Arquivo · Link | Documento · Carpeta · Archivo · Enlace | — | — | Google Drive |
| Upload | Importer (a button) · Ajouter un fichier | Fazer upload (a button) · Enviar arquivo | Subir | Slack | Google Drive | Google Drive, Slack |
| Download | Télécharger | Baixar | Descargar | — | Google | Google |
| Search | Rechercher | Pesquisar | Buscar | Todoist, Notion | Notion, Google | Slack, Notion, Google |
| Keyboard shortcuts | Raccourcis clavier | Atalhos de teclado | Atajos de teclado | Todoist | Todoist, Google | Google, Todoist |
| Undo | Annuler (name the action where Cancel is beside it: *Annuler le déplacement*) | Desfazer (name the action where Cancel is beside it: *Desfazer a movimentação*) | Deshacer | Slack, Gmail | Gmail, Slack | Gmail, Slack |
| Copy link | Copier le lien | Copiar link | Copiar enlace | Google, Todoist | Google, Todoist | Google, Notion |
| Plan · Free plan · Upgrade | Forfait · Forfait gratuit · Passer à un forfait supérieur | Plano · Plano gratuito · Fazer upgrade | Plan · Plan gratuito · Mejorar el plan | Slack, Notion, monday.com | Slack, Notion | Slack, Notion |
| Billing · Seat | Facturation · Place | Faturamento · Licença | Facturación · Puesto | Notion | Notion, Microsoft | Slack, Notion |
| Token | Jeton | Token | Token | Asana | GitHub | GitHub |
| Agent · MCP server | Agent · Serveur MCP | Agente · Servidor MCP | Agente · Servidor MCP | Notion, monday.com | — | Notion |
| Offline | Hors ligne | Offline | Sin conexión | Notion, Apple | Notion | Google, Notion |
| Theme · Light · Dark · System | Thème · Clair · Sombre · Système | Tema · Claro · Escuro · Sistema | Tema · Claro · Oscuro · Sistema | Apple | Apple, Google | Apple, Google |
| Time · Log time | Temps · Saisir du temps | Tempo · Registrar tempo | Tiempo · Registrar tiempo | — | — | — |
| Time log | Journal de temps | Registro de tempo | Registro de tiempo | — | — | — |
| Today · Tomorrow · Yesterday | Aujourd’hui · Demain · Hier | Hoje · Amanhã · Ontem | Hoy · Mañana · Ayer | Todoist | Todoist | Todoist |
| Just now · 5m ago · 2h ago | À l’instant · Il y a 5 min · Il y a 2 h | Agora mesmo · Há 5 min · Há 2 h | Ahora mismo · Hace 5 min · Hace 2 h | CLDR | CLDR | CLDR |
| Load more · Show all | Afficher plus · Tout afficher | Carregar mais · Mostrar tudo | Cargar más · Mostrar todo | Slack, Notion | Slack, Notion | Slack, Notion |
| Cancel · Save · Close · Done · Continue · Back · Next | Annuler · Enregistrer · Fermer · Terminé · Continuer · Retour · Suivant | Cancelar · Salvar · Fechar · Concluído · Continuar · Voltar · Avançar | Cancelar · Guardar · Cerrar · Listo · Continuar · Atrás · Siguiente | Slack, Google, Microsoft | Google, Microsoft | Google, Microsoft |
| Delete · Remove · Edit · Duplicate | Supprimer · Retirer · Modifier · Dupliquer | Excluir · Remover · Editar · Duplicar | Eliminar · Quitar · Editar · Duplicar | — | Google, Microsoft | Google, Microsoft |
| Template · Save as template · Rename | Modèle · Enregistrer comme modèle · Renommer | Modelo · Salvar como modelo · Renomear | Plantilla · Guardar como plantilla · Cambiar nombre | Notion, Asana | Notion, Asana | Notion, Asana |
| Leave (a project, a channel) | Quitter (*Quitter le projet*) | Sair (*Sair do projeto*) | Salir (*Salir del proyecto*) | Slack, Asana | Slack, Asana | Slack, Asana |
| Try again | Réessayez. | Tente novamente. | Inténtalo de nuevo. | Google, Microsoft | Google, Microsoft | Google, Microsoft |
| Version · Release notes · Security update | Version · Notes de version · Mise à jour de sécurité | Versão · Notas da versão · Atualização de segurança | Versión · Notas de la versión · Actualización de seguridad | Apple, Microsoft | Apple, Microsoft | Apple, Microsoft |
| Backup · Dismiss (a notice) | Sauvegarde · Ignorer | Backup · Dispensar | Copia de seguridad · Descartar | Apple, Microsoft | Google, Android | Google, Android |

### Indonesian, Korean and Chinese

The same rows, in a table of their own so that four columns do not make
the first one unreadable. Taken from what Slack, Asana, Notion, Google
Workspace and Microsoft 365 say in each, with Lark/Feishu and DingTalk for
the mainland's Chinese and KakaoWork and Naver Works for Korean. Simplified
is the mainland's words (项目, 文件, 设置) and Traditional Taiwan's (專案,
檔案, 設定), not one converted into the other's characters. Like the
Portuguese and Spanish, these wait for a native speaker's reading.

| English | Indonesian | Korean | Chinese, simplified | Chinese, traditional | Taken from |
| --- | --- | --- | --- | --- | --- |
| Sign in / Sign out | Masuk / Keluar | 로그인 / 로그아웃 | 登录 / 退出登录 | 登入 / 登出 | Google, Slack, Notion |
| Sign up / Create an account | Daftar / Buat akun | 가입하기 / 계정 만들기 | 注册 / 创建账号 | 註冊 / 建立帳號 | Notion, Asana, Google |
| Password · Forgot your password? | Kata sandi · Lupa kata sandi? | 비밀번호 · 비밀번호를 잊으셨나요? | 密码 · 忘记密码？ | 密碼 · 忘記密碼？ | Google, Slack |
| Two-factor authentication | Autentikasi dua faktor | 2단계 인증 | 双重验证 | 雙重驗證 | Slack, Notion, Google (ko) |
| Verification code · code | Kode verifikasi · kode | 인증 코드 · 코드 | 验证码 | 驗證碼 | Google, Slack |
| Recovery codes | Kode pemulihan | 복구 코드 | 恢复码 | 復原碼 | Slack, GitHub, Google |
| Passkey | Kunci sandi | 패스키 | 通行密钥 | 通行密鑰 | Google (id), Apple |
| Account · Settings | Akun · Pengaturan | 계정 · 설정 | 账号 · 设置 | 帳號 · 設定 | Slack, Notion, Google |
| Workspace | Ruang kerja | 워크스페이스 | 工作区 | 工作區 | Slack, Notion |
| Owner · Admin · Member · Guest · Client | Pemilik · Admin · Anggota · Tamu · Klien | 소유자 · 관리자 · 멤버 · 게스트 · 클라이언트 | 所有者 · 管理员 · 成员 · 访客 · 客户 | 擁有者 · 管理員 · 成員 · 訪客 · 客戶 | Slack, Notion |
| People & Agents (the place) | Orang & agen | 사람 및 에이전트 | 成员与智能体 | 成員與代理程式 | Slack's People |
| People (a project's) | Orang | 사람 | 成员 | 成員 | Asana, Notion |
| Invite · Invitation | Undang · Undangan | 초대 · 초대장 | 邀请 · 邀请 | 邀請 · 邀請 | Slack, Asana |
| Project · Projects | Proyek | 프로젝트 | 项目 | 專案 | Asana, Microsoft |
| My Tasks | Tugas saya | 내 작업 | 我的任务 | 我的任務 | Asana |
| Task · Sub-task | Tugas · Subtugas | 작업 · 하위 작업 | 任务 · 子任务 | 任務 · 子任務 | Asana, Microsoft Planner |
| Assignee · Assign · Unassigned | Penerima tugas · Tugaskan · Belum ditugaskan | 담당자 · 담당자 지정 · 담당자 없음 | 负责人 · 分配 · 未分配 | 負責人 · 指派 · 未指派 | Asana, Feishu, Microsoft |
| Subscribe / Unsubscribe · Subscribed | Ikuti / Berhenti mengikuti · Mengikuti | 팔로우 / 팔로우 취소 · 팔로우 중 | 关注 / 取消关注 · 已关注 | 追蹤 / 取消追蹤 · 追蹤中 | Slack, Asana |
| Mention · @everyone | Sebutan · @semua | 멘션 · @모두 | 提及 · @所有人 | 提及 · @所有人 | Slack |
| List · Board · Column · Card | Daftar · Papan · Kolom · Kartu | 목록 · 보드 · 열 · 카드 | 列表 · 看板 · 列 · 卡片 | 清單 · 看板 · 欄 · 卡片 | Trello, Asana |
| Label | Label | 라벨 | 标签 | 標籤 | Todoist, Asana |
| Priority | Prioritas | 우선순위 | 优先级 | 優先順序 | Todoist, Microsoft |
| Due · Due date · Starts | Tenggat · Tanggal tenggat · Mulai | 마감 · 마감일 · 시작 | 截止 · 截止日期 · 开始 | 截止 · 截止日期 · 開始 | Asana, Microsoft To Do |
| Done · Finish · Reopen | Selesai · Selesaikan · Buka lagi | 완료 · 완료하기 · 다시 열기 | 已完成 · 完成 · 重新打开 | 已完成 · 完成 · 重新開啟 | Asana, Microsoft To Do |
| Overdue | Terlambat | 기한 지남 | 已逾期 | 已逾期 | Google Tasks, Microsoft To Do |
| Repeat · Doesn’t repeat · Every day · Every weekday · Every Friday | Ulangi · Tidak berulang · Setiap hari · Setiap hari kerja · Setiap Jumat | 반복 · 반복 안함 · 매일 · 매주 평일 · 매주 금요일 | 重复 · 不重复 · 每天 · 每个工作日 · 每周五 | 重複 · 不重複 · 每天 · 每個工作日 · 每週五 | Google Calendar |
| Sprint | Sprint | 스프린트 | 迭代 | 衝刺 | Jira (ko, zh-TW), Feishu Project, PingCode (zh-CN) |
| Archive / Unarchive · Restore | Arsipkan / Batalkan pengarsipan · Pulihkan | 보관 / 보관 취소 · 복원 | 归档 / 取消归档 · 恢复 | 封存 / 取消封存 · 還原 | Notion, Gmail, Microsoft |
| Bin · Delete forever | Sampah · Hapus permanen | 휴지통 · 영구 삭제 | 回收站 · 永久删除 | 垃圾桶 · 永久刪除 | Google Drive, Notion |
| Notifications · Mark all as read | Notifikasi · Tandai semua sudah dibaca | 알림 · 모두 읽음으로 표시 | 通知 · 全部标为已读 | 通知 · 全部標示為已讀 | Gmail, Microsoft |
| Activity | Aktivitas | 활동 | 动态 | 動態 | Slack (id, ko), Feishu, DingTalk |
| Chat (the place, every room) | Obrolan | 채팅 | 聊天 | 聊天 | Google Chat, Microsoft Teams, KakaoWork |
| Chat (a project's tab) | Obrolan | 채팅 | 聊天 | 聊天 | Google Chat, Microsoft Teams |
| Channel · Direct message | Saluran · Pesan langsung | 채널 · 다이렉트 메시지 | 频道 · 私信 | 頻道 · 私訊 | Slack |
| Thread · Reply · Replies | Utas · Balas · Balasan | 스레드 · 답글 · 답글 | 话题 · 回复 · 回复 | 討論串 · 回覆 · 回覆 | Slack, Feishu (话题) |
| Pin / Unpin | Sematkan / Lepas sematan | 고정 / 고정 해제 | 置顶 / 取消置顶 | 釘選 / 取消釘選 | Slack, Feishu, Microsoft (zh-TW) |
| Message · Send | Pesan · Kirim | 메시지 · 보내기 | 消息 · 发送 | 訊息 · 傳送 | Slack, Feishu |
| Reaction · Comment | Reaksi · Komentar | 반응 · 댓글 | 表情回应 · 评论 | 表情回應 · 留言 | Slack, Notion, Google Docs |
| Announcements · Announcement · Post (verb) | Pengumuman · Pengumuman · Posting | 공지 · 공지 · 게시 | 公告 · 公告 · 发布 | 公告 · 公告 · 發布 | Microsoft Teams, DingTalk, Naver Works |
| Files (the tab) · Docs · Images · Uploads · Links (its types) | File · Dokumen · Gambar · Unggahan · Tautan | 파일 · 문서 · 이미지 · 업로드 · 링크 | 文件 · 文档 · 图片 · 上传 · 链接 | 檔案 · 文件 · 圖片 · 上傳 · 連結 | Google Drive |
| Recent · My documents · Shared with me | Terbaru · Dokumen saya · Dibagikan kepada saya | 최근 · 내 문서 · 나와 공유됨 | 最近 · 我的文档 · 与我共享 | 最近 · 我的文件 · 與我共用 | Google Drive |
| Type · All types · Filter (Files' filters) | Jenis · Semua jenis · Filter | 유형 · 모든 유형 · 필터 | 类型 · 所有类型 · 筛选 | 類型 · 所有類型 · 篩選 | Google Drive |
| Move to… · Moved to Brand | Pindahkan ke… · Dipindahkan ke Brand | 이동… · Brand(으)로 이동함 | 移动到… · 已移动到 Brand | 移至… · 已移至 Brand | Google Drive |
| Recently Deleted (a project's Files) · 30 days left | Baru dihapus · Sisa 30 hari | 최근 삭제된 항목 · 30일 남음 | 最近删除 · 剩余 30 天 | 最近刪除 · 剩下 30 天 | Apple (Files, Photos, Notes) |
| Document · Folder · File · Link | Dokumen · Folder · File · Tautan | 문서 · 폴더 · 파일 · 링크 | 文档 · 文件夹 · 文件 · 链接 | 文件 · 資料夾 · 檔案 · 連結 | Google Drive |
| Upload | Unggah | 업로드 | 上传 | 上傳 | Google Drive, Slack |
| Download | Unduh | 다운로드 | 下载 | 下載 | Google |
| Search | Cari | 검색 | 搜索 | 搜尋 | Slack, Notion, Google |
| Keyboard shortcuts | Pintasan keyboard | 키보드 단축키 | 键盘快捷键 | 鍵盤快速鍵 | Google, Microsoft |
| Undo | Urungkan | 실행 취소 | 撤销 | 復原 | Gmail, Microsoft |
| Copy link | Salin tautan | 링크 복사 | 复制链接 | 複製連結 | Google, Notion |
| Plan · Free plan · Upgrade | Paket · Paket gratis · Upgrade | 요금제 · 무료 요금제 · 업그레이드 | 套餐 · 免费版 · 升级 | 方案 · 免費方案 · 升級 | Slack, Notion, Feishu |
| Billing · Seat | Penagihan · Kursi | 결제 · 시트 | 账单 · 席位 | 帳單 · 席次 | Notion, Slack, Figma (ko) |
| Token | Token | 토큰 | 令牌 | 權杖 | GitHub, Microsoft |
| Agent · MCP server | Agen · Server MCP | 에이전트 · MCP 서버 | 智能体 · MCP 服务器 | 代理程式 · MCP 伺服器 | Notion, Coze, Microsoft Copilot (zh-TW) |
| Offline | Offline | 오프라인 | 离线 | 離線 | Google, Notion |
| Theme · Light · Dark · System | Tema · Terang · Gelap · Sistem | 테마 · 라이트 · 다크 · 시스템 | 主题 · 浅色 · 深色 · 跟随系统 | 主題 · 淺色 · 深色 · 跟隨系統 | Apple, Google |
| Time · Log time | Waktu · Catat waktu | 시간 · 시간 기록 | 工时 · 记录工时 | 工時 · 記錄工時 | Feishu Project, Jira |
| Time log | Catatan waktu | 시간 기록 | 工时记录 | 工時紀錄 | Feishu Project, Jira |
| Today · Tomorrow · Yesterday | Hari ini · Besok · Kemarin | 오늘 · 내일 · 어제 | 今天 · 明天 · 昨天 | 今天 · 明天 · 昨天 | Todoist, Google |
| Just now · 5m ago · 2h ago | Baru saja · 5 mnt lalu · 2 jam lalu | 방금 · 5분 전 · 2시간 전 | 刚刚 · 5 分钟前 · 2 小时前 | 剛剛 · 5 分鐘前 · 2 小時前 | CLDR |
| Load more · Show all | Muat lainnya · Tampilkan semua | 더 보기 · 모두 보기 | 加载更多 · 显示全部 | 載入更多 · 顯示全部 | Slack, Notion |
| Cancel · Save · Close · Done · Continue · Back · Next | Batal · Simpan · Tutup · Selesai · Lanjutkan · Kembali · Berikutnya | 취소 · 저장 · 닫기 · 완료 · 계속 · 뒤로 · 다음 | 取消 · 保存 · 关闭 · 完成 · 继续 · 返回 · 下一步 | 取消 · 儲存 · 關閉 · 完成 · 繼續 · 返回 · 下一步 | Google, Microsoft |
| Delete · Remove · Edit · Duplicate | Hapus · Keluarkan (a person) / Hapus · Edit · Duplikat | 삭제 · 제거 · 편집 · 복제 | 删除 · 移除 · 编辑 · 创建副本 | 刪除 · 移除 · 編輯 · 建立副本 | Google, Microsoft |
| Template · Save as template · Rename | Template · Simpan sebagai template · Ganti nama | 템플릿 · 템플릿으로 저장 · 이름 바꾸기 | 模板 · 存为模板 · 重命名 | 範本 · 儲存為範本 · 重新命名 | Notion, Google |
| Leave (a project, a channel) | Keluar (*Keluar dari proyek*) | 나가기 (*프로젝트 나가기*) | 退出 (*退出项目*) | 離開 (*離開專案*) | Slack, Asana |
| Try again | Coba lagi. | 다시 시도해 주세요. | 请重试。 | 請再試一次。 | Google, Microsoft |
| Version · Release notes · Security update | Versi · Catatan rilis · Pembaruan keamanan | 버전 · 릴리스 노트 · 보안 업데이트 | 版本 · 更新说明 · 安全更新 | 版本 · 版本資訊 · 安全性更新 | Apple, Microsoft |
| Backup · Dismiss (a notice) | Cadangan · Tutup | 백업 · 닫기 | 备份 · 忽略 | 備份 · 關閉 | Google, Android |
| Calendar · Event | Kalender · Acara | 캘린더 · 일정 | 日历 · 日程 | 日曆 · 活動 | Google Calendar, Feishu, Naver Works |
| Timeline | Linimasa | 타임라인 | 时间线 | 時間軸 | Asana, Notion |
| Members (the screen) | Anggota | 멤버 | 成员 | 成員 | Slack, Notion |
| Feedback (a project's page) | Masukan | 피드백 | 反馈 | 意見回饋 | Google, Microsoft |

## How the French is written

- **Vous**, always.
- **Buttons are infinitives** — *Enregistrer*, *Ajouter une tâche*,
  *Marquer comme lu*. **Instructions are imperatives** — *Choisissez une
  conversation.*, *Saisissez le code.*
- **Sentence case**, as in English.
- **Empty states**: *Aucune tâche pour l’instant*, *Aucun message*.
- **Errors** say what happened and what to do, and end with a full stop:
  *Impossible d’enregistrer. Vérifiez votre connexion et réessayez.*
- **Agreement**: a task is feminine — *terminée*, *attribuée*, *suivie*;
  a project, a document, a message masculine.
- **Typography**: a narrow no-break space (U+202F, ` `) before `?`, `!`
  and `;`; a no-break space (U+00A0, ` `) before `:` and inside « »;
  the apostrophe `’`; the ellipsis `…`. Numbers and dates from `LOCALE`.
- **Counts**: `one(n)` from `data/words.ts` — French counts 0 and 1 as one.
- Product names and things people type are never translated: Tuff, Slack,
  Claude, ChatGPT, MCP, a task's title.

## How the Portuguese is written

- **Você**, always — never *tu*, never *o senhor*.
- **Buttons are infinitives** — *Salvar*, *Cancelar*, *Adicionar tarefa*,
  *Marcar como lido*. **Instructions are imperatives** — *Escolha uma
  conversa.*, *Digite o código.*
- **Sentence case**, as in English: *Nova tarefa*, not *Nova Tarefa*.
- **Empty states**: *Nenhuma tarefa ainda*, *Nenhuma mensagem*.
- **Errors** say what happened and what to do, and end with a full stop:
  *Não foi possível salvar. Verifique sua conexão e tente novamente.*
- **Agreement**: a task is feminine — *concluída*, *atribuída*, *atrasada*;
  a project, a document, a message masculine (*mensagem* is feminine:
  *mensagem enviada*).
- **Typography**: no space before `?`, `!`, `:` or `;`; quotes are
  “aspas curvas” (and ‘simples’ inside them), never « »; the ellipsis `…`.
  Numbers and dates from `LOCALE` (`pt-BR`: *5 de out.*, *1.234,5*).
- **Counts**: `one(n)` — Portuguese counts 0 and 1 as one, as French does.
- **No calques**: *há 5 min*, not *5 min atrás*; *Nenhuma tarefa ainda*,
  not *Não há tarefas ainda*; *Excluir*, not *Deletar*.
- Product names and things people type are never translated.

## How the Spanish is written

The template for every language after it — `docs/specs/languages.md`.

- **Tú**, always, as Slack, Notion and Asana say it in Spanish — never
  *usted*. Spain's Spanish (`es-ES`: *añadir*, *ordenador*), kept as
  neutral as it allows: no *vosotros* forms where a sentence can be
  turned to avoid them.
- **Buttons are infinitives** — *Guardar*, *Añadir tarea*, *Marcar como
  leído*. **Instructions are imperatives** — *Elige una conversación.*,
  *Escribe el código.*
- **Sentence case**, as in English: *Nueva tarea*, not *Nueva Tarea*.
- **Empty states**: *Aún no hay tareas*, *No hay mensajes*.
- **Errors** say what happened and what to do, and end with a full stop:
  *No se pudo guardar. Inténtalo de nuevo.*
- **Agreement**: a task, a folder, a label, a list are feminine —
  *completada*, *asignada*, *vencida*; a project, a document, an
  announcement, a message, a file, a channel masculine. A feed line on the
  thing itself agrees with it: *la creó*, *lo creó* (`SAID.feminine`).
- **Typography**: an opening `¿` and `¡`; no space before `?`, `!`, `:` or
  `;`; quotes “ ”; the ellipsis `…`. Numbers and dates from `LOCALE`
  (`es-ES`: *5 oct*, *1234*, *12 345*). One o'clock takes the singular:
  *a la 1:00*, *a las 9:00*.
- **Counts**: `one(n)` — Spanish counts only 1 as one.
- **No calques**: *hace 5 min*, not *5 min atrás*; *Eliminar* for delete
  and *Quitar* for remove, not *Borrar*; *Iniciar sesión*, never
  *loguearse*; no *customizar*, *setear*, *resetear*.
- Product names, code and things people type are never translated; *runner*,
  *token*, *webhook*, *prompt*, *pull request*, *issue* and *commit* stay
  as developers say them in Spanish.

## The glossary in Italian, Russian, Ukrainian and Turkish

The same rows, for four of the languages written after Spanish: a table
of their own rather than four more columns on the one above, which is
already as wide as a screen. Gathered the same way — Asana, Trello,
Todoist, Slack, Google, Microsoft and Apple in each language, from their
help and screens and from memory of them — and waiting for a native
speaker's reading like the Portuguese and the Spanish. Slack and Notion
have no Russian, Ukrainian or Turkish; there Google, Microsoft, Trello,
Asana and Telegram decided.

| English | Italian | Russian | Ukrainian | Turkish |
| --- | --- | --- | --- | --- |
| Sign in / Sign out | Accedi / Esci | Войти / Выйти | Увійти / Вийти | Giriş yap / Çıkış yap |
| Sign up / Create an account | Registrati / Crea un account | Зарегистрироваться / Создать аккаунт | Зареєструватися / Створити акаунт | Kaydol / Hesap oluştur |
| Password · Forgot your password? | Password · Password dimenticata? | Пароль · Забыли пароль? | Пароль · Забули пароль? | Şifre · Şifrenizi mi unuttunuz? |
| Two-factor authentication | Autenticazione a due fattori | Двухфакторная аутентификация | Двофакторна автентифікація | İki faktörlü kimlik doğrulama |
| Verification code · code | Codice di verifica · codice | Код подтверждения · код | Код підтвердження · код | Doğrulama kodu · kod |
| Recovery codes | Codici di recupero | Резервные коды | Резервні коди | Yedek kodlar |
| Passkey | Passkey | Ключ доступа | Ключ доступу | Geçiş anahtarı |
| Account · Settings | Account · Impostazioni | Аккаунт · Настройки | Акаунт · Налаштування | Hesap · Ayarlar |
| Workspace | Area di lavoro | Рабочее пространство | Робочий простір | Çalışma alanı |
| Owner · Admin · Member · Guest · Client | Proprietario · Amministratore · Membro · Ospite · Cliente | Владелец · Администратор · Участник · Гость · Клиент | Власник · Адміністратор · Учасник · Гість · Клієнт | Sahip · Yönetici · Üye · Misafir · Müşteri |
| People & Agents (the place) | Persone e agenti | Люди и агенты | Люди та агенти | Kişiler ve ajanlar |
| People (a project's) | Persone | Люди | Люди | Kişiler |
| Invite · Invitation | Invita · Invito | Пригласить · Приглашение | Запросити · Запрошення | Davet et · Davet |
| Project · Projects | Progetto · Progetti | Проект · Проекты | Проєкт · Проєкти | Proje · Projeler |
| My Tasks | Le mie attività | Мои задачи | Мої завдання | Görevlerim |
| Task · Sub-task | Attività · Sottoattività | Задача · Подзадача | Завдання · Підзавдання | Görev · Alt görev |
| Assignee · Assign · Unassigned | Assegnatario · Assegna · Non assegnata | Исполнитель · Назначить · Без исполнителя | Виконавець · Призначити · Без виконавця | Atanan kişi · Ata · Atanmamış |
| Subscribe / Unsubscribe · Subscribed | Segui / Non seguire più · Seguita | Подписаться / Отписаться · Вы подписаны | Підписатися / Відписатися · Ви підписані | Takip et / Takibi bırak · Takip ediliyor |
| Mention · @everyone | Menzione · @tutti | Упоминание · @все | Згадка · @усі | Bahsetme · @herkes |
| List · Board · Column · Card | Lista · Bacheca · Colonna · Scheda | Список · Доска · Колонка · Карточка | Список · Дошка · Колонка · Картка | Liste · Pano · Sütun · Kart |
| Label | Etichetta | Метка | Мітка | Etiket |
| Priority | Priorità | Приоритет | Пріоритет | Öncelik |
| Due · Due date · Starts | Scadenza · Data di scadenza · Inizio | Срок · Срок выполнения · Начало | Термін · Термін виконання · Початок | Son tarih · Bitiş tarihi · Başlangıç |
| Done · Finish · Reopen | Completata · Completa · Riapri | Выполнена · Выполнить · Открыть снова | Виконано · Виконати · Відкрити знову | Tamamlandı · Tamamla · Yeniden aç |
| Overdue | In ritardo | Просрочена | Прострочено | Gecikmiş |
| Repeat · Doesn’t repeat · Every day · Every weekday · Every Friday | Ripeti · Non si ripete · Tutti i giorni · Tutti i giorni feriali · Ogni venerdì | Повторять · Не повторяется · Каждый день · По будням · Каждую пятницу | Повторювати · Не повторюється · Щодня · У робочі дні · Щоп’ятниці | Tekrarla · Tekrarlanmaz · Her gün · Hafta içi her gün · Her cuma |
| Sprint | Sprint | Спринт | Спринт | Sprint |
| Archive / Unarchive · Restore | Archivia / Annulla archiviazione · Ripristina | Архивировать / Вернуть из архива · Восстановить | Архівувати / Повернути з архіву · Відновити | Arşivle / Arşivden çıkar · Geri yükle |
| Bin · Delete forever | Cestino · Elimina definitivamente | Корзина · Удалить навсегда | Кошик · Видалити назавжди | Çöp kutusu · Kalıcı olarak sil |
| Notifications · Mark all as read | Notifiche · Segna tutto come letto | Уведомления · Отметить все как прочитанные | Сповіщення · Позначити все як прочитане | Bildirimler · Tümünü okundu olarak işaretle |
| Activity (a project's tab, the feed) | Cronologia | Активность | Активність | Akış |
| Event · Calendar | Evento · Calendario | Событие · Календарь | Подія · Календар | Etkinlik · Takvim |
| Chat (the place, every room) | Conversazioni | Чаты | Чати | Sohbetler |
| Chat (a project's tab) | Chat | Чат | Чат | Sohbet |
| Channel · Direct message | Canale · Messaggio diretto | Канал · Личное сообщение | Канал · Особисте повідомлення | Kanal · Doğrudan mesaj |
| Thread · Reply · Replies | Thread · Rispondi · Risposte | Ветка · Ответить · Ответы | Гілка · Відповісти · Відповіді | İleti dizisi · Yanıtla · Yanıtlar |
| Pin / Unpin | Fissa / Sblocca | Закрепить / Открепить | Закріпити / Відкріпити | Sabitle / Sabitlemeyi kaldır |
| Message · Send | Messaggio · Invia | Сообщение · Отправить | Повідомлення · Надіслати | Mesaj · Gönder |
| Reaction · Comment | Reazione · Commento | Реакция · Комментарий | Реакція · Коментар | Tepki · Yorum |
| Announcements · Announcement · Post (verb) | Annunci · Annuncio · Pubblica | Объявления · Объявление · Опубликовать | Оголошення · Оголошення · Опублікувати | Duyurular · Duyuru · Yayınla |
| Files (the tab) · Docs · Images · Uploads · Links (its types) | File · Documenti · Immagini · Caricati · Link | Файлы · Документы · Изображения · Загруженные · Ссылки | Файли · Документи · Зображення · Завантажені · Посилання | Dosyalar · Belgeler · Görseller · Yüklenenler · Bağlantılar |
| Recent · My documents · Shared with me | Recenti · I miei documenti · Condivisi con me | Недавние · Мои документы · Доступные мне | Нещодавні · Мої документи · Доступні мені | Son kullanılanlar · Belgelerim · Benimle paylaşılanlar |
| Type · All types · Filter (Files' filters) | Tipo · Tutti i tipi · Filtra | Тип · Все типы · Фильтр | Тип · Усі типи · Фільтр | Tür · Tüm türler · Filtrele |
| Move to… · Moved to Brand | Sposta in… · Spostato in Brand | Переместить в… · Перемещено в «Brand» | Перемістити до… · Переміщено до «Brand» | Taşı… · Taşındı: Brand |
| Recently Deleted (a project's Files) · 30 days left | Eliminati di recente · Mancano 30 giorni | Недавно удалённые · Осталось 30 дней | Нещодавно видалені · Залишилося 30 днів | Son Silinenler · 30 gün kaldı |
| Document · Folder · File · Link | Documento · Cartella · File · Link | Документ · Папка · Файл · Ссылка | Документ · Папка · Файл · Посилання | Belge · Klasör · Dosya · Bağlantı |
| Upload | Carica | Загрузить | Завантажити | Yükle |
| Download | Scarica | Скачать | Скачати | İndir |
| Search | Cerca | Поиск (a field) · Найти (a button) | Пошук · Знайти | Ara |
| Keyboard shortcuts | Scorciatoie da tastiera | Быстрые клавиши | Комбінації клавіш | Klavye kısayolları |
| Undo | Annulla (name the action where Cancel is beside it: *Annulla lo spostamento*) | Отменить (*Отменить перемещение* beside Cancel) | Скасувати (*Скасувати переміщення* beside Cancel) | Geri al |
| Copy link | Copia link | Копировать ссылку | Копіювати посилання | Bağlantıyı kopyala |
| Plan · Free plan · Upgrade | Piano · Piano gratuito · Passa a un piano superiore | Тариф · Бесплатный тариф · Повысить тариф | Тариф · Безкоштовний тариф · Покращити тариф | Plan · Ücretsiz plan · Planı yükselt |
| Billing · Seat | Fatturazione · Licenza | Оплата · Место | Оплата · Місце | Faturalandırma · Lisans |
| Token | Token | Токен | Токен | Token |
| Agent · MCP server | Agente · Server MCP | Агент · MCP-сервер | Агент · MCP-сервер | Ajan · MCP sunucusu |
| Offline | Offline | Нет подключения · офлайн | Немає з’єднання · офлайн | Çevrimdışı |
| Theme · Light · Dark · System | Tema · Chiaro · Scuro · Sistema | Тема · Светлая · Тёмная · Как в системе | Тема · Світла · Темна · Як у системі | Tema · Açık · Koyu · Sistem |
| Time · Log time | Tempo · Registra tempo | Время · Записать время | Час · Записати час | Süre · Süre kaydet |
| Time log | Registro tempo | Учёт времени | Облік часу | Süre kaydı |
| Today · Tomorrow · Yesterday | Oggi · Domani · Ieri | Сегодня · Завтра · Вчера | Сьогодні · Завтра · Учора | Bugün · Yarın · Dün |
| Just now · 5m ago · 2h ago | Adesso · 5 min fa · 2 h fa | Только что · 5 мин назад · 2 ч назад | Щойно · 5 хв тому · 2 год тому | Az önce · 5 dk önce · 2 sa önce |
| Load more · Show all | Carica altro · Mostra tutto | Загрузить ещё · Показать все | Завантажити ще · Показати всі | Daha fazla yükle · Tümünü göster |
| Cancel · Save · Close · Done · Continue · Back · Next | Annulla · Salva · Chiudi · Fine · Continua · Indietro · Avanti | Отмена · Сохранить · Закрыть · Готово · Продолжить · Назад · Далее | Скасувати · Зберегти · Закрити · Готово · Продовжити · Назад · Далі | İptal · Kaydet · Kapat · Bitti · Devam · Geri · İleri |
| Delete · Remove · Edit · Duplicate | Elimina · Rimuovi · Modifica · Duplica | Удалить · Убрать · Изменить · Дублировать | Видалити · Прибрати · Редагувати · Дублювати | Sil · Kaldır · Düzenle · Çoğalt |
| Template · Save as template · Rename | Modello · Salva come modello · Rinomina | Шаблон · Сохранить как шаблон · Переименовать | Шаблон · Зберегти як шаблон · Перейменувати | Şablon · Şablon olarak kaydet · Yeniden adlandır |
| Leave (a project, a channel) | Esci (*Esci dal progetto*) | Выйти (*Выйти из проекта*) | Вийти (*Вийти з проєкту*) | Ayrıl (*Projeden ayrıl*) |
| Try again | Riprova. | Попробуйте ещё раз. | Спробуйте ще раз. | Tekrar deneyin. |
| Version · Release notes · Security update | Versione · Note di rilascio · Aggiornamento di sicurezza | Версия · Что нового · Обновление безопасности | Версія · Що нового · Оновлення безпеки | Sürüm · Sürüm notları · Güvenlik güncellemesi |
| Backup · Dismiss (a notice) | Backup · Ignora | Резервная копия · Скрыть | Резервна копія · Приховати | Yedek · Kapat |

Three choices worth knowing. Italian has one word, *attività*, for a task
(Asana, Todoist, Microsoft Planner) and for activity, so the feed is
*Cronologia* and a task keeps *attività*. Turkish has one word,
*etkinlik*, for a calendar event (Google, Outlook) and for activity, so
the feed is *Akış*. And an agent is *ajan* in Turkish, as people say it
about AI, where Microsoft writes *aracı*.

## How the Italian is written

- **Tu**, as Slack, Asana and Trello say it in Italian — never *Lei*.
- **Buttons and instructions are imperatives of tu**, as Italian
  interfaces write both — *Salva*, *Aggiungi attività*, *Segna come
  letto*; *Scegli una conversazione.*, *Inserisci il codice.*
- **Sentence case**: *Nuova attività*, not *Nuova Attività*.
- **Empty states**: *Ancora nessuna attività*, *Nessun messaggio*.
- **Errors** say what happened and what to do, and end with a full stop:
  *Impossibile salvare. Riprova.*
- **Agreement**: a task (*attività*), a folder, a label, a list are
  feminine — *completata*, *assegnata*, *l’ha creata*; a project, a
  document, an announcement, a message, a file, a channel, an event
  masculine. `SAID.feminine`: a task.
- **Typography**: the apostrophe `’`; no space before `?`, `!` or `:`;
  quotes “ ”; the ellipsis `…`. Numbers and dates from `LOCALE`
  (`it-IT`: *5 ott*, *1234*, *12.345*).
- **Counts**: `one(n)` — Italian counts only 1 as one.
- English that Italian interfaces keep stays English: *account*,
  *password*, *link*, *file*, *chat*, *thread*, *token*, *webhook*,
  *backup*, *sprint*, *runner*, *prompt*, *pull request*, *issue*.

## How the Russian is written

- **вы**, lowercase, as Google, Microsoft and Asana write it in Russian.
  No bureaucratese: *Не удалось сохранить*, not *Произошла ошибка при
  сохранении*; *Добавить задачу*, not *Осуществить добавление задачи*.
- **Buttons are infinitives** — *Сохранить*, *Добавить задачу*,
  *Отметить как прочитанное*. **Instructions are imperatives of вы** —
  *Выберите чат.*, *Введите код.*
- **Sentence case**: *Новая задача*.
- **Empty states**: *Задач пока нет*, *Сообщений нет*.
- **Errors**: *Не удалось сохранить. Попробуйте ещё раз.*
- **Counts**: `plural(n, { one, few, many, other })` wherever a number
  counts something — *1 задача*, *2 задачи*, *5 задач* — never
  `n === 1`.
- **A thing's name in a slot** never has to inflect: *Задача: …*,
  *в проекте «…»*, *в канале «…»*.
- **Who did it.** The past tense agrees with the person, whose gender the
  product does not know, so a verb about somebody is written as Trello
  writes it in Russian: *создал(а)*, *добавил(а)*, *удалил(а)*. Where the
  feminine is not an ending on the masculine, another verb is chosen.
- **Gender of things**: a task (*задача*) and a folder (*папка*) are
  feminine; a project, a document, a file, a list masculine; an
  announcement (*объявление*) and an event (*событие*) neuter, which
  takes the masculine's pronoun (*его*). `SAID.feminine`: a task.
- **Typography**: quotes « »; the dash —; *ё* written; no space before
  `?`, `!` or `:`; the ellipsis `…`. Numbers and dates from `LOCALE`
  (`ru-RU`: *5 окт.*, *1234*, *12 345*).
- Product names, code and what people type stay as written; *токен*,
  *вебхук*, *промпт*, *раннер* as Russian developers say them; *pull
  request*, *issue* and *commit* in Latin letters.

## How the Ukrainian is written

- **Ukrainian, not Russian in Ukrainian letters**: *завдання*, not
  *задача*; *налаштування*, *сповіщення*, *надіслати*, *скасувати*,
  *пошук*, *зберегти*, *вилучити*; the 2019 spelling, *проєкт*.
- **ви**, lowercase. **Buttons are infinitives** — *Зберегти*, *Додати
  завдання*; **instructions imperatives** — *Виберіть чат.*, *Введіть
  код.*
- **Sentence case**: *Нове завдання*.
- **Empty states**: *Завдань поки немає*, *Повідомлень немає*.
- **Errors**: *Не вдалося зберегти. Спробуйте ще раз.*
- **Counts**: `plural(n, { one, few, many, other })` — *1 завдання*,
  *2 завдання*, *5 завдань* — never `n === 1`.
- **A thing's name in a slot** never has to inflect: *Завдання: …*,
  *у проєкті «…»*.
- **Who did it**: *створив(-ла)*, *додав(-ла)*, *видалив(-ла)*, as the
  Russian does.
- **Gender of things**: a task (*завдання*) and an announcement
  (*оголошення*) are neuter, which takes the masculine's pronoun
  (*його*); a document and a file masculine; a folder (*папка*) and an
  event (*подія*) feminine. `SAID.feminine`: nothing a feed line ends on.
- **Typography**: quotes « »; the apostrophe `’` (*п’ятниця*,
  *з’єднання*); the dash —; no space before `?`, `!` or `:`. Numbers and
  dates from `LOCALE` (`uk-UA`).

## How the Turkish is written

- **Siz**, as Google, Microsoft and Trello say it in Turkish: *Tekrar
  deneyin.*, *Bir sohbet seçin.*
- **Buttons are short imperatives**, as Turkish interfaces write them —
  *Kaydet*, *Görev ekle*, *Okundu olarak işaretle*.
- **Sentence case**: *Yeni görev*; *İ i* and *I ı* kept apart.
- **Empty states**: *Henüz görev yok*, *Mesaj yok*.
- **Errors**: *Kaydedilemedi. Tekrar deneyin.*
- **No suffix on somebody else's word.** A name, a title or a number put
  into a sentence takes no case ending (*{name}'e*, *{project}'de*): the
  sentence is turned so it stands alone — *Proje: …*, *Atanan kişi: …*
  — or the suffix goes on a fixed word after it (*… projesinde*,
  *… kanalına*).
- **Counts**: a noun after a number stays singular — *1 görev*,
  *5 görev* — so a counted word has one form.
- **The feed** puts the verb before the thing, as the English does; in
  Turkish that is an inverted sentence — *Ayşe oluşturdu* and then the
  task — which a log reads as it is. No gender anywhere
  (`SAID.feminine` false).
- **Typography**: quotes “ ”; the apostrophe `’`; no space before `?`,
  `!` or `:`. Numbers and dates from `LOCALE` (`tr-TR`: *5 Eki*,
  *1.234*).

## How the Indonesian is written

- **Anda**, as Google and Notion write it, with a capital A — never
  *kamu*, never *Saudara*. Sentences short; no *silakan* before every
  instruction.
- **Buttons are the plain verb** — *Simpan*, *Tambahkan tugas*, *Tandai
  sudah dibaca*. **Instructions are the same verb, with a full stop** —
  *Pilih percakapan.*, *Masukkan kode.*
- **Sentence case**: *Tugas baru*, not *Tugas Baru*.
- **Empty states**: *Belum ada tugas*, *Tidak ada pesan*.
- **Errors** say what happened and what to do: *Tidak dapat menyimpan.
  Coba lagi.*
- **No plural and no gender**: a number says how many — *5 tugas*, never
  *tugas-tugas*. `one()` is never true; `SAID.feminine` is false.
- **Loanwords as Indonesian software keeps them**: *file*, *folder*,
  *link* is *tautan*, *upload* is *unggah*, *offline*, *template*, *token*,
  *webhook*, *sprint*. Numbers and dates from `LOCALE` (`id-ID`: *5 Okt*,
  *1.234*, a 24-hour clock written *14.05*).
- Product names, code and things people type are never translated.

## How the Korean is written

- **해요체** in sentences — *저장했어요*, *다시 시도해 주세요*, *이 작업을
  삭제할까요?* — as Toss, Kakao and Notion's Korean speak; never
  *합니다* in one place and *해요* in the next.
- **Buttons are a noun or a verb's stem**, as Korean apps write them:
  *저장*, *취소*, *삭제*, *작업 추가*, *읽음으로 표시*, *더 보기*.
- **Empty states**: *아직 작업이 없어요*, *메시지가 없어요*.
- **Errors**: *저장하지 못했어요. 다시 시도해 주세요.*
- **Particles change with the word before them** (을/를, 이/가, 은/는,
  (으)로). In a line of our own, write the right one. Where a name is put in
  — a task's title, a person, a list — use `josa(word, '을')` from
  `./grammar.js`, which reads the last syllable, or turn the sentence so no
  particle follows it (*작업 이름: Fix the login*).
- **No plural and no gender**: a counter word where Korean needs one —
  *작업 5개*, *5명*, *3일* — and `one()` is never true.
- **A person's name** takes *님* with a space where the line addresses or
  names them politely (*Sam 님*); nowhere else.
- **Spacing** is Korean's own (띄어쓰기): *할 일*, *다시 열기*. Lines break
  between words (`word-break: keep-all`), so a long label wraps whole.
- Numbers and dates from `LOCALE` (`ko-KR`: *10월 5일*, *오후 2:05*).
- Product names, code and things people type are never translated.

## How the Chinese is written

Two written languages, not one converted: **simplified** as the mainland
writes it (`zh-CN`: 项目, 文件, 设置, 账号, 登录) and **traditional** as Taiwan
does (`zh-TW`: 專案, 檔案, 設定, 帳號, 登入). A word Taiwan uses differently is
Taiwan's word — 資料夾 not 文件夾, 連結 not 鏈接, 儲存 not 保存, 預設 not 默認,
訊息 not 消息.

- **你, not 您**: friendly and plain, as Feishu, Notion and Slack write
  Chinese; 您 only where a line would be cold without it, which is almost
  nowhere.
- **Buttons are verbs or short phrases**: 保存 / 儲存, 添加任务 / 新增任務,
  标为已读 / 標示為已讀.
- **Empty states**: 暂无任务 / 尚無任務, 还没有消息 / 還沒有訊息.
- **Errors**: 无法保存，请重试。/ 無法儲存，請再試一次。
- **Punctuation is full-width** — ，。？！：；（）「」 in traditional and “ ”
  in simplified — and nothing at the end of a button or a label. No space
  between Chinese characters; one space between Chinese and Latin text or
  a number, as the platforms write it: *5 个任务*, *在 Slack 中*.
- **No plural and no gender**: a measure word where Chinese wants one —
  *5 个任务* / *5 個任務*, *3 人*, *2 天* — and `one()` is never true.
- Numbers and dates from `LOCALE` (`zh-CN`: *10月5日*; `zh-TW`: *10月5日*,
  *下午2:05*).
- Product names, code and things people type are never translated.

## The glossary in Armenian

Eastern Armenian, as Armenia writes it, in a table of its own. Taken from
what Google Workspace, Microsoft 365, Telegram and Facebook say in
Armenian, from their screens and help and from memory of them; Slack,
Notion and Asana have no Armenian. Where an everyday borrowed word is what
people say — *ֆայլ*, *չատ*, *թոքեն*, *սպրինտ* — it is the word, not a
coined one. Like the others, it waits for a native speaker's reading.

| English | Armenian | Taken from |
| --- | --- | --- |
| Sign in / Sign out | Մուտք գործել / Դուրս գալ | Google, Facebook |
| Sign up / Create an account | Գրանցվել / Ստեղծել հաշիվ | Google, Facebook |
| Password · Forgot your password? | Գաղտնաբառ · Մոռացե՞լ եք գաղտնաբառը | Google |
| Two-factor authentication | Երկքայլ վավերացում | Google |
| Verification code · code | Հաստատման կոդ · կոդ | Google, Telegram |
| Recovery codes | Պահուստային կոդեր | Google |
| Passkey | Մուտքի բանալի | Google |
| Account · Settings | Հաշիվ · Կարգավորումներ | Google, Telegram |
| Workspace | Աշխատանքային տարածք | Google Workspace, Microsoft |
| Owner · Admin · Member · Guest · Client | Սեփականատեր · Ադմինիստրատոր · Անդամ · Հյուր · Հաճախորդ | Telegram, Google |
| People & Agents (the place) | Մարդիկ և գործակալներ | — |
| People (a project's) | Մարդիկ | — |
| Invite · Invitation | Հրավիրել · Հրավեր | Google, Telegram |
| Project · Projects | Նախագիծ · Նախագծեր | Microsoft |
| My Tasks | Իմ առաջադրանքները | Google Tasks |
| Task · Sub-task | Առաջադրանք · Ենթաառաջադրանք | Google Tasks, Microsoft To Do |
| Assignee · Assign · Unassigned | Պատասխանատու · Նշանակել · Առանց պատասխանատուի | Google Docs (assign) |
| Subscribe / Unsubscribe · Subscribed | Հետևել / Չհետևել · Հետևում եք | Facebook |
| Mention · @everyone | Նշում · @բոլորը | Telegram, Facebook |
| List · Board · Column · Card | Ցուցակ · Տախտակ · Սյունակ · Քարտ | — |
| Label | Պիտակ | Gmail |
| Priority | Առաջնահերթություն | Microsoft |
| Due · Due date · Starts | Ժամկետ · Վերջնաժամկետ · Սկիզբ | Google Tasks |
| Done · Finish · Reopen | Կատարված · Նշել կատարված · Նորից բացել | Google Tasks |
| Overdue | Ժամկետանց | Google Tasks |
| Repeat · Doesn’t repeat · Every day · Every weekday · Every Friday | Կրկնել · Չի կրկնվում · Ամեն օր · Աշխատանքային օրերին · Ամեն ուրբաթ | Google Calendar |
| Sprint | Սպրինտ | — |
| Archive / Unarchive · Restore | Արխիվացնել / Հանել արխիվից · Վերականգնել | Gmail, Google Drive |
| Bin · Delete forever | Աղբարկղ · Ընդմիշտ ջնջել | Google Drive |
| Notifications · Mark all as read | Ծանուցումներ · Նշել բոլորը որպես կարդացված | Gmail, Telegram |
| Activity (a project's tab, the feed) | Ակտիվություն | Facebook |
| Event · Calendar | Միջոցառում · Օրացույց | Google Calendar |
| Chat (the place, every room) | Չատեր | — |
| Chat (a project's tab) | Չատ | — |
| Channel · Direct message | Ալիք · Անձնական հաղորդագրություն | Telegram |
| Thread · Reply · Replies | Շղթա · Պատասխանել · Պատասխաններ | Gmail, Outlook |
| Pin / Unpin | Ամրացնել / Ապամրացնել | Telegram |
| Message · Send | Հաղորդագրություն · Ուղարկել | Telegram, Gmail |
| Reaction · Comment | Արձագանք · Մեկնաբանություն | Facebook, Google Docs |
| Announcements · Announcement · Post (verb) | Հայտարարություններ · Հայտարարություն · Հրապարակել | Facebook |
| Files (the tab) · Docs · Images · Uploads · Links (its types) | Ֆայլեր · Փաստաթղթեր · Պատկերներ · Վերբեռնումներ · Հղումներ | Google Drive |
| Recent · My documents · Shared with me | Վերջինները · Իմ փաստաթղթերը · Ինձ հետ կիսված | Google Drive |
| Type · All types · Filter (Files' filters) | Տեսակ · Բոլոր տեսակները · Զտել | Google Drive |
| Move to… · Moved to Brand | Տեղափոխել… · Տեղափոխվեց «Brand» | Google Drive |
| Recently Deleted (a project's Files) · 30 days left | Վերջերս ջնջված · Մնաց 30 օր | Apple |
| Document · Folder · File · Link | Փաստաթուղթ · Թղթապանակ · Ֆայլ · Հղում | Google Drive |
| Upload | Վերբեռնել | Google Drive |
| Download | Ներբեռնել | Google |
| Search | Որոնել (a button) · Որոնում (a field) | Google, Telegram |
| Keyboard shortcuts | Ստեղնային դյուրանցումներ | Google |
| Undo | Հետարկել | Gmail, Google Docs |
| Copy link | Պատճենել հղումը | Google |
| Plan · Free plan · Upgrade | Պլան · Անվճար պլան · Բարելավել պլանը | Google One |
| Billing · Seat | Վճարումներ · Տեղ | Google Workspace |
| Token | Թոքեն | — |
| Agent · MCP server | Գործակալ · MCP սերվեր | Microsoft Copilot |
| Offline | Անցանց | Google |
| Theme · Light · Dark · System | Թեմա · Բաց · Մուգ · Ինչպես համակարգում | Google, Telegram |
| Time · Log time | Ժամանակ · Գրանցել ժամանակ | — |
| Time log | Ժամանակի հաշվառում | — |
| Today · Tomorrow · Yesterday | Այսօր · Վաղը · Երեկ | Google Calendar |
| Just now · 5m ago · 2h ago | Հենց նոր · 5 ր առաջ · 2 ժ առաջ | CLDR |
| Load more · Show all | Բեռնել ավելին · Ցույց տալ բոլորը | Google |
| Cancel · Save · Close · Done · Continue · Back · Next | Չեղարկել · Պահել · Փակել · Պատրաստ է · Շարունակել · Հետ · Հաջորդը | Google, Microsoft |
| Delete · Remove · Edit · Duplicate | Ջնջել · Հեռացնել · Խմբագրել · Կրկնօրինակել | Google, Microsoft |
| Template · Save as template · Rename | Ձևանմուշ · Պահել որպես ձևանմուշ · Վերանվանել | Google Docs |
| Leave (a project, a channel) | Լքել (*Լքել նախագիծը*) | Telegram |
| Try again | Նորից փորձեք։ | Google |
| Version · Release notes · Security update | Տարբերակ · Ինչ է նոր · Անվտանգության թարմացում | Google, Microsoft |
| Backup · Dismiss (a notice) | Պահուստային պատճեն · Փակել | Google |
| Timeline | Ժամանակագիծ | — |
| Members (the screen) | Անդամներ | Telegram, Google |
| Feedback (a project's page) | Հետադարձ կապ | Google |

Three choices worth knowing. A task is *առաջադրանք*, as Google Tasks
says it, not *խնդիր*, which is also a problem. The feed is
*Ակտիվություն*, the word Armenian apps and people use, where
*գործունեություն* reads as a company's report. And a chat is *չատ*, as
people say it, where Telegram's *զրույց* is a conversation of any kind.

## How the Armenian is written

- **Դուք**, capitalised where it addresses the reader, as Google writes
  it — never *դու*. Plain and short: *Չհաջողվեց պահել*, not *Պահպանման
  ընթացքում տեղի ունեցավ սխալ*.
- **Buttons are infinitives** — *Պահել*, *Ավելացնել առաջադրանք*, *Նշել
  որպես կարդացված*. **Instructions are imperatives of Դուք** — *Ընտրեք
  չատը։*, *Մուտքագրեք կոդը։*
- **Sentence case**: *Նոր առաջադրանք*.
- **Empty states**: *Առաջադրանքներ դեռ չկան*, *Հաղորդագրություններ չկան*.
- **Errors**: *Չհաջողվեց պահել։ Նորից փորձեք։*
- **Punctuation is Armenian's own.** A sentence ends on `։` (U+0589), not
  a Latin colon, which reads as one. A question is `՞` (U+055E) over the
  stressed vowel of the word asked about — *Ջնջե՞լ առաջադրանքը*,
  *Մոռացե՞լ եք* — never a `?` at the end. Where English puts a colon
  between a label and its value, Armenian puts `՝` (U+055D) on the label:
  *Պատասխանատու՝ Sam*. Quotes « »; the ellipsis `…`. Nothing at the end
  of a button or a label.
- **Counts**: a noun after a number stays singular — *1 առաջադրանք*,
  *5 առաջադրանք* — so a counted word has one form. `one()` reads nought
  and one as one (CLDR), and is used only where a line drops the number.
- **No gender** (`SAID.feminine` false), and a verb does not agree with
  the person: one *ստեղծեց* for anybody.
- **Somebody else's word takes no ending.** An Armenian noun takes its
  article and its case as an ending (*նախագիծը*, *նախագծում*), and a
  name, a title or a number put into a line cannot be given the right
  one. The sentence is turned so it stands alone — *Նախագիծ՝ …*, *«…»
  նախագծում* — or the ending goes on a fixed word after it. A person's
  name stands bare before the verb, as a log reads (*Sam ստեղծեց*). A
  product's name in Latin letters takes its ending after a hyphen, as
  Armenian writes it: *Slack-ում*, *Tuff-ի*.
- Numbers and dates from `LOCALE` (`hy-AM`: *հոկտեմբերի 5*, *5 հոկ*,
  *12 345*, *14:05*) — and from CLDR's own words in Chrome, Edge and the
  desktop app, which carry no Armenian (`SPELLED` in `hy/grammar.ts`).
- **A long label keeps its word.** A task's facts give a label 72 pixels
  beside its mark and a second line under it, and an Armenian word is
  often longer than both: the label carries a soft hyphen (`\u00ad`) at
  the syllable it may break on — *Առաջնա\u00adհերթություն*,
  *Կարգա\u00adվիճակ*, *Նշանակ\u00adված*, *Պիտակ\u00adներ*,
  *Ժամանակա\u00adցույց* — rather than being cut to a shorter word. It is
  invisible wherever the word fits.
- Product names, code and things people type are never translated;
  *MCP*, *webhook*, *prompt*, *pull request*, *issue* and *commit* stay in
  Latin letters, as Armenian developers write them.
