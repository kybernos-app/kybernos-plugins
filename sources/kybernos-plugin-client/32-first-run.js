    // ── The first run: one conversation with Kaby
    // Sign in, a field of work, a goal, a starter kit and a first task, in one thread that ends in the chat. The texts are SHIPPED here for
    // English, French, Spanish and Arabic, and are NOT read from the translation runtime: that one needs a model, and this is what gets the
    // person one. English is the default; the language of the first run is its own (picked in its header) and never changes the app's.
    //
    // It is plain DOM on purpose: a full-screen layer that owes nothing to the shell's React cycle. The pure part below is tested by
    // scripts/test-onboarding.mjs, which runs the block as-is.

    // KB-OB-CORE-BEGIN
    const KB_OB_LANGS = [
      { id: 'en', name: 'English', short: 'EN', rtl: false },
      { id: 'fr', name: 'Français', short: 'FR', rtl: false },
      { id: 'es', name: 'Español', short: 'ES', rtl: false },
      { id: 'ar', name: 'العربية', short: 'AR', rtl: true },
    ]
    // The ids are the ones the previous wizard stored in onboarding.json: an existing file stays valid.
    const KB_OB_MODES = ['code', 'bureau']
    // Where each provider hands out keys. The wizard only shows the address: it opens nothing by itself.
    /** The providers drawn as chips on the key page. */
    const KB_OB_KEY_CHIPS = ['anthropic', 'openai', 'google']
    const KB_OB_PROVIDERS = [
      { id: 'anthropic', name: 'Anthropic', logo: 'anthropic', host: 'console.anthropic.com', path: '/settings/keys' },
      { id: 'openai', name: 'OpenAI', logo: 'openai', host: 'platform.openai.com', path: '/api-keys' },
      { id: 'deepseek', name: 'DeepSeek', logo: 'deepseek', host: 'platform.deepseek.com', path: '/api_keys' },
      { id: 'google', name: 'Google Gemini', short: 'Google', logo: 'google', host: 'aistudio.google.com', path: '/apikey' },
      { id: 'other', name: null, logo: null, host: null, path: '' },
    ]
    // [en, fr, es, ar]. English is the fallback of every other language.
    const KB_OB_T = {
      'day.0': ['Sundays', 'le dimanche', 'los domingos', 'كل أحد'],
      'day.1': ['Mondays', 'le lundi', 'los lunes', 'كل اثنين'],
      'day.2': ['Tuesdays', 'le mardi', 'los martes', 'كل ثلاثاء'],
      'day.3': ['Wednesdays', 'le mercredi', 'los miércoles', 'كل أربعاء'],
      'day.4': ['Thursdays', 'le jeudi', 'los jueves', 'كل خميس'],
      'day.5': ['Fridays', 'le vendredi', 'los viernes', 'كل جمعة'],
      'day.6': ['Saturdays', 'le samedi', 'los sábados', 'كل سبت'],
      'day.7': ['every day', 'chaque jour', 'cada día', 'كل يوم'],
      'day.8': ['weekdays', 'en semaine', 'de lunes a viernes', 'أيام العمل'],
      'day.9': ['day {d} of each month', 'le {d} de chaque mois', 'el día {d} de cada mes', 'يوم {d} من كل شهر'],
      'meet': ['Meet Kaby', 'Voici Kaby', 'Conoce a Kaby', 'تعرّف على Kaby'],
      'start': ['Start', 'Commencer', 'Empezar', 'ابدأ'],
      'report': ['Report a problem', 'Signaler un problème', 'Informar de un problema', 'الإبلاغ عن مشكلة'],
      'online.link': ['I already have Kybernos online', 'J’ai déjà un Kybernos en ligne', 'Ya tengo Kybernos en línea', 'لدي Kybernos على الإنترنت بالفعل'],
      'online.t': ['Open your Kybernos online', 'Ouvrir ton Kybernos en ligne', 'Abre tu Kybernos en línea', 'افتح Kybernos الخاص بك على الإنترنت'],
      'online.here': ['On this computer', 'Sur cet ordinateur', 'En este equipo', 'على هذا الحاسوب'],
      'online.here.s': ['Kaby runs in this app. Tasks move on while the app is open and the computer is on.', 'Kaby tourne dans cette app. Les tâches avancent tant que l’app est ouverte et l’ordinateur allumé.', 'Kaby funciona en esta app. Las tareas avanzan mientras la app está abierta y el equipo encendido.', 'يعمل Kaby في هذا التطبيق. تتقدم المهام ما دام التطبيق مفتوحًا والحاسوب يعمل.'],
      'online.there': ['Online, on your Kybernos', 'En ligne, sur ton Kybernos', 'En línea, en tu Kybernos', 'على الإنترنت، على Kybernos الخاص بك'],
      'online.there.s': ['Kaby runs on your own computer in the cloud, not on this one.', 'Kaby tourne sur ton propre ordinateur dans le cloud, pas sur celui-ci.', 'Kaby funciona en tu propio equipo en la nube, no en este.', 'يعمل Kaby على حاسوبك الخاص في السحابة، لا على هذا الحاسوب.'],
      'online.open': ['Open in the browser', 'Ouvrir dans le navigateur', 'Abrir en el navegador', 'افتح في المتصفح'],
      'online.signin': ['Sign in to open it', 'Me connecter pour l’ouvrir', 'Iniciar sesión para abrirlo', 'سجّل الدخول لفتحه'],
      'online.keep': ['What is on this computer stays here: nothing goes online.', 'Ce qui est sur cet ordinateur y reste : rien ne part en ligne.', 'Lo que está en este equipo se queda aquí: nada se sube.', 'ما على هذا الحاسوب يبقى هنا: لا شيء يُرفع إلى الإنترنت.'],
      'online.make': ['No Kybernos online yet? Create it from your account', 'Pas encore de Kybernos en ligne ? Le créer depuis ton compte', '¿Aún no tienes Kybernos en línea? Créalo desde tu cuenta', 'ليس لديك Kybernos على الإنترنت بعد؟ أنشئه من حسابك'],
      'online.opened': ['Your Kybernos opened in the browser.', 'Ton Kybernos s’est ouvert dans le navigateur.', 'Tu Kybernos se abrió en el navegador.', 'فُتح Kybernos الخاص بك في المتصفح.'],
      'online.none': ['This account has no Kybernos online yet.', 'Ce compte n’a pas encore de Kybernos en ligne.', 'Esta cuenta aún no tiene Kybernos en línea.', 'لا يملك هذا الحساب Kybernos على الإنترنت بعد.'],
      'online.signedout': ['Sign in first: your Kybernos online is tied to your account.', 'Connecte-toi d’abord : ton Kybernos en ligne est lié à ton compte.', 'Inicia sesión primero: tu Kybernos en línea está ligado a tu cuenta.', 'سجّل الدخول أولًا: Kybernos الخاص بك على الإنترنت مرتبط بحسابك.'],
      'online.err': ['It cannot be opened right now. Try again in a moment.', 'Impossible de l’ouvrir pour l’instant. Réessaie dans un moment.', 'No se puede abrir ahora. Inténtalo de nuevo en un momento.', 'تعذّر فتحه الآن. حاول مرة أخرى بعد قليل.'],
      'wel.t': ['Welcome to Kybernos', 'Bienvenue dans Kybernos', 'Bienvenido a Kybernos', 'مرحبًا بك في Kybernos'],
      'langs': ['Language', 'Langue', 'Idioma', 'اللغة'],
      'skip': ['Skip', 'Passer', 'Omitir', 'تخطي'],
      'wel.h': ['An assistant that does the work with you.', 'Un assistant qui fait le travail avec toi.', 'Un asistente que hace el trabajo contigo.', 'مساعد ينجز العمل معك.'],
      'wel.p1': ['Does things', 'Fait les choses', 'Hace las cosas', 'ينجز المهام'],
      'wel.p1.s': ['Kaby uses your connected apps and its skills to finish your tasks.', 'Kaby utilise tes apps connectées et ses compétences pour finir tes tâches.', 'Kaby usa tus apps conectadas y sus habilidades para terminar tus tareas.', 'يستخدم Kaby تطبيقاتك المتصلة ومهاراته لإنهاء مهامك.'],
      'wel.p2': ['Works while you’re away', 'Travaille quand tu n’es pas là', 'Trabaja cuando no estás', 'يعمل في غيابك'],
      'wel.p2.s': ['Your automations run at the time you choose, within your budget.', 'Tes automatisations tournent à l’heure que tu choisis, dans les limites de ton budget.', 'Tus automatizaciones se ejecutan a la hora que eliges, dentro de tu presupuesto.', 'تعمل أتمتتك في الوقت الذي تختاره، ضمن ميزانيتك.'],
      'wel.p3': ['Runs where you want', 'Tourne où tu veux', 'Funciona donde quieras', 'يعمل حيث تريد'],
      'wel.p3.s': ['On this computer, or online on your own Kybernos.', 'Sur cet ordinateur, ou en ligne sur ton propre Kybernos.', 'En este equipo o en línea, en tu propio Kybernos.', 'على هذا الحاسوب، أو عبر الإنترنت على Kybernos الخاص بك.'],
      'wel.p4': ['Leaves you in charge', 'Te laisse la main', 'Te deja el control', 'يتركك صاحب القرار'],
      'wel.p4.s': ['Kaby asks before sending, publishing or spending.', 'Kaby te demande avant d’envoyer, de publier ou de dépenser.', 'Kaby te pregunta antes de enviar, publicar o gastar.', 'يسألك Kaby قبل الإرسال أو النشر أو الإنفاق.'],
      'foot.back': ['Back', 'Retour', 'Atrás', 'رجوع'],
      'foot.later': ['Not now', 'Pas maintenant', 'Ahora no', 'ليس الآن'],
      'dots': ['Step {n} of {all}', 'Étape {n} sur {all}', 'Paso {n} de {all}', 'الخطوة {n} من {all}'],
      'who.t': ['Who is it for?', 'C’est pour qui ?', '¿Para quién es?', 'لمن هذا؟'],
      'who.me': ['For me', 'Pour moi', 'Para mí', 'لي'],
      'who.team': ['For my team', 'Pour mon équipe', 'Para mi equipo', 'لفريقي'],
      'who.team.s': ['Each person on your team will have their own Kybernos, with a shared budget. You’ll invite them from your account, on the website.', 'Chacun de ton équipe aura son propre Kybernos, avec un budget commun. Tu inviteras tes collègues depuis ton compte, sur le site.', 'Cada persona de tu equipo tendrá su propio Kybernos, con un presupuesto común. Los invitarás desde tu cuenta, en el sitio web.', 'سيحصل كل فرد في فريقك على Kybernos خاص به، بميزانية مشتركة. ستدعوهم من حسابك على الموقع.'],
      'mem.team': ['They use Kybernos with their team.', 'Utilise Kybernos avec son équipe.', 'Usa Kybernos con su equipo.', 'يستخدم Kybernos مع فريقه.'],
      'cancel': ['Cancel', 'Annuler', 'Cancelar', 'إلغاء'],
      'cont': ['Continue', 'Continuer', 'Continuar', 'متابعة'],
      'retry': ['Try again', 'Réessayer', 'Reintentar', 'أعد المحاولة'],
      'send': ['Send', 'Envoyer', 'Enviar', 'إرسال'],
      'edit': ['Change', 'Modifier', 'Cambiar', 'تغيير'],
      'step.signin': ['Sign in', 'Connexion', 'Acceso', 'تسجيل الدخول'],
      'step.field': ['You', 'Toi', 'Tú', 'أنت'],
      'step.goal': ['Your goal', 'Ton but', 'Tu meta', 'هدفك'],
      'step.kit': ['Let’s go', 'C’est parti', 'Vamos', 'لننطلق'],
      'step.apps': ['Your tools', 'Tes outils', 'Tus herramientas', 'أدواتك'],
      'apps.t': ['Shall we connect your tools?', 'On branche tes outils ?', '¿Conectamos tus herramientas?', 'هل نربط أدواتك؟'],
      'apps.s': ['With your mail and your calendar, Kaby can sort, prepare and remind you of things. It always asks before sending anything.', 'Avec ta messagerie et ton agenda, Kaby peut trier, préparer et te rappeler les choses. Il demande toujours avant d’envoyer quoi que ce soit.', 'Con tu correo y tu agenda, Kaby puede ordenar, preparar y recordarte las cosas. Siempre pregunta antes de enviar nada.', 'مع بريدك وتقويمك، يستطيع Kaby الفرز والتحضير وتذكيرك بالأمور. ويسأل دائمًا قبل إرسال أي شيء.'],
      'apps.s.none': ['Two last things before we start.', 'Deux dernières choses avant de commencer.', 'Dos últimas cosas antes de empezar.', 'أمران أخيران قبل أن نبدأ.'],
      'apps.connect': ['Connect', 'Connecter', 'Conectar', 'ربط'],
      'apps.wait': ['Approve it in the tab that opened…', 'Valide dans l’onglet qui s’est ouvert…', 'Apruébalo en la pestaña que se abrió…', 'وافق في التبويب الذي فُتح…'],
      'apps.open': ['Open the page again', 'Rouvrir la page', 'Abrir la página de nuevo', 'افتح الصفحة مجددًا'],
      'apps.done': ['Connected', 'Connecté', 'Conectado', 'مربوط'],
      'apps.failed': ['That did not work. Try again?', 'Ça n’a pas marché. Réessayer ?', 'No funcionó. ¿Reintentar?', 'لم ينجح ذلك. إعادة المحاولة؟'],
      'apps.plan': ['Your plan does not include connected apps.', 'Ton offre n’inclut pas les apps connectées.', 'Tu plan no incluye apps conectadas.', 'خطتك لا تشمل التطبيقات المتصلة.'],
      'apps.limit': ['You have reached the number of apps your plan allows.', 'Tu as atteint le nombre d’apps que permet ton offre.', 'Has alcanzado el número de apps que permite tu plan.', 'وصلت إلى عدد التطبيقات الذي تسمح به خطتك.'],
      'apps.more': ['Hundreds of other apps can be connected later, in the settings.', 'Des centaines d’autres apps se connectent plus tard, dans les réglages.', 'Cientos de apps más se conectan luego, en los ajustes.', 'يمكن ربط مئات التطبيقات الأخرى لاحقًا من الإعدادات.'],
      'apps.models': ['Do you also have an account with another AI provider (OpenAI, Mistral…)?', 'Tu as aussi un compte chez un autre fournisseur d’IA (OpenAI, Mistral…) ?', '¿Tienes también una cuenta con otro proveedor de IA (OpenAI, Mistral…)?', 'هل لديك أيضًا حساب لدى مزوّد ذكاء اصطناعي آخر (OpenAI، Mistral…)؟'],
      'apps.addkey': ['Add its key', 'Ajouter sa clé', 'Añadir su clave', 'أضف مفتاحه'],
      'apps.keyed': ['{name} added: its models are in your list.', '{name} ajouté : ses modèles sont dans ta liste.', '{name} añadido: sus modelos están en tu lista.', 'تمت إضافة {name}: نماذجه في قائمتك.'],
      'apps.notify': ['Shall I tell you when a task is done?', 'Je te préviens quand une tâche est finie ?', '¿Te aviso cuando una tarea termine?', 'هل أُعلمك عند انتهاء مهمة؟'],
      'apps.notify.on': ['Turn on notifications', 'Activer les notifications', 'Activar las notificaciones', 'تفعيل الإشعارات'],
      'apps.notify.ok': ['Notifications are on.', 'Notifications activées.', 'Notificaciones activadas.', 'الإشعارات مفعّلة.'],
      'apps.notify.no': ['Your browser said no: you can change that in its settings.', 'Ton navigateur a refusé : tu peux changer ça dans ses réglages.', 'Tu navegador dijo que no: puedes cambiarlo en sus ajustes.', 'رفض متصفحك: يمكنك تغيير ذلك من إعداداته.'],
      'apps.skip': ['Nothing for now', 'Rien pour l’instant', 'Nada por ahora', 'لا شيء الآن'],
      'steps': ['Steps', 'Étapes', 'Pasos', 'الخطوات'],
      'side.kaby': ['Your assistant', 'Ton assistant', 'Tu asistente', 'مساعدك'],
      'typing': ['Kaby is writing…', 'Kaby écrit…', 'Kaby está escribiendo…', 'Kaby يكتب…'],
      'hi.t': ['Hi, I’m Kaby.', 'Salut, moi c’est Kaby.', 'Hola, soy Kaby.', 'مرحبًا، أنا Kaby.'],
      'hi.s': ['Sign in and we start.', 'Connecte-toi et on commence.', 'Inicia sesión y empezamos.', 'سجّل الدخول ولنبدأ.'],
      'hi.s.mail': ['Sign in or create your account. Free to try, no bank card.', 'Connecte-toi ou crée ton compte. Essai sans carte bancaire.', 'Inicia sesión o crea tu cuenta. Prueba sin tarjeta bancaria.', 'سجّل الدخول أو أنشئ حسابك. تجربة دون بطاقة مصرفية.'],
      'hi.s.key': ['Add your key and we start.', 'Ajoute ta clé et on commence.', 'Añade tu clave y empezamos.', 'أضف مفتاحك ونبدأ.'],
      'si.google': ['Continue with Google', 'Continuer avec Google', 'Continuar con Google', 'المتابعة عبر Google'],
      'si.apple': ['Continue with Apple', 'Continuer avec Apple', 'Continuar con Apple', 'المتابعة عبر Apple'],
      'si.email': ['Continue with email', 'Continuer avec un e-mail', 'Continuar con el correo', 'المتابعة بالبريد الإلكتروني'],
      'si.na': ['{name} sign-in isn’t offered by this server.', 'La connexion {name} n’est pas proposée par ce serveur.', 'Este servidor no ofrece el acceso con {name}.', 'تسجيل الدخول عبر {name} غير متاح على هذا الخادم.'],
      'si.nocloud': ['Accounts aren’t available on this install.', 'Les comptes ne sont pas disponibles sur cette installation.', 'Las cuentas no están disponibles en esta instalación.', 'الحسابات غير متاحة في هذا التثبيت.'],
      'si.other': ['Other ways to start', 'Autres façons de commencer', 'Otras formas de empezar', 'طرق أخرى للبدء'],
      'si.or': ['or', 'ou', 'o', 'أو'],
      'si.soon': ['Soon', 'Bientôt', 'Pronto', 'قريبًا'],
      'si.mail': ['Your email', 'Ton e-mail', 'Tu correo', 'بريدك الإلكتروني'],
      'si.go': ['Continue', 'Continuer', 'Continuar', 'متابعة'],
      'si.code': ['We send you a 6-digit code. No password.', 'On t’envoie un code à 6 chiffres. Pas de mot de passe.', 'Te enviamos un código de 6 cifras. Sin contraseña.', 'نرسل إليك رمزًا من 6 أرقام. دون كلمة مرور.'],
      'si.accept.both': ['By continuing, you accept the {terms} and the {privacy}.', 'En continuant, tu acceptes les {terms} et la {privacy}.', 'Al continuar, aceptas las {terms} y la {privacy}.', 'بالمتابعة، فإنك تقبل {terms} و{privacy}.'],
      'si.accept.terms': ['By continuing, you accept the {terms}.', 'En continuant, tu acceptes les {terms}.', 'Al continuar, aceptas las {terms}.', 'بالمتابعة، فإنك تقبل {terms}.'],
      'si.accept.privacy': ['By continuing, you accept the {privacy}.', 'En continuant, tu acceptes la {privacy}.', 'Al continuar, aceptas la {privacy}.', 'بالمتابعة، فإنك تقبل {privacy}.'],
      'si.terms': ['Terms of use', 'Conditions d’utilisation', 'Condiciones de uso', 'شروط الاستخدام'],
      'si.privacy': ['Privacy policy', 'Politique de confidentialité', 'Política de privacidad', 'سياسة الخصوصية'],
      'si.key': ['I have my own API key', 'J’ai ma propre clé API', 'Tengo mi propia clave API', 'لدي مفتاح API خاص بي'],
      'si.browser': ['You finish signing in in your browser.', 'La connexion se termine dans ton navigateur.', 'El acceso se completa en tu navegador.', 'يكتمل تسجيل الدخول في متصفحك.'],
      // the phone app already holds the account (it could not hand it to this host): only the assistant's own approval is left
      'si.step': ['The assistant needs your approval once.', 'L’assistant a besoin de ton accord, une seule fois.', 'El asistente necesita tu aprobación una vez.', 'يحتاج المساعد إلى موافقتك مرة واحدة.'],
      'si.approve': ['Approve in the browser', 'Approuver dans le navigateur', 'Aprobar en el navegador', 'وافق في المتصفح'],
      'hi.step': ['One more step and we start.', 'Encore une étape et on commence.', 'Un paso más y empezamos.', 'خطوة أخرى ونبدأ.'],
      'wait.t': ['Finish in your browser', 'Termine dans ton navigateur', 'Termina en tu navegador', 'أكمل في متصفحك'],
      'wait.s': ['Check that the code matches, then approve.', 'Vérifie que le code est le même, puis approuve.', 'Comprueba que el código coincide y aprueba.', 'تأكد من تطابق الرمز ثم وافق.'],
      'wait.code': ['Your code', 'Ton code', 'Tu código', 'رمزك'],
      'wait.copy': ['Copy code', 'Copier le code', 'Copiar código', 'انسخ الرمز'],
      'wait.copied': ['Copied', 'Copié', 'Copiado', 'تم النسخ'],
      'wait.reopen': ['Open the page again', 'Rouvrir la page', 'Abrir la página otra vez', 'افتح الصفحة من جديد'],
      'wait.state': ['Waiting for you…', 'En attente…', 'Esperando…', 'في انتظارك…'],
      'err.t': ['Sign-in didn’t finish', 'La connexion n’a pas abouti', 'El acceso no se completó', 'لم يكتمل تسجيل الدخول'],
      'err.expired': ['The code expired.', 'Le code a expiré.', 'El código caducó.', 'انتهت صلاحية الرمز.'],
      'err.denied': ['The request was refused.', 'La demande a été refusée.', 'La solicitud fue rechazada.', 'رُفض الطلب.'],
      'err.net': ['Kybernos couldn’t be reached.', 'Kybernos est injoignable.', 'No se pudo contactar con Kybernos.', 'تعذّر الوصول إلى Kybernos.'],
      'acct': ['Kybernos account', 'Compte Kybernos', 'Cuenta Kybernos', 'حساب Kybernos'],
      'other.t': ['Start without an account', 'Commencer sans compte', 'Empezar sin cuenta', 'ابدأ دون حساب'],
      'other.key': ['Your own API key', 'Ta clé API', 'Tu propia clave API', 'مفتاح API الخاص بك'],
      'other.key.d': ['Anthropic, OpenAI, Google and more', 'Anthropic, OpenAI, Google et d’autres', 'Anthropic, OpenAI, Google y más', 'Anthropic وOpenAI وGoogle وغيرها'],
      'other.local': ['A model on this computer', 'Un modèle sur cet ordinateur', 'Un modelo en este equipo', 'نموذج على هذا الحاسوب'],
      'other.local.d': ['Private, works offline', 'Privé, fonctionne hors ligne', 'Privado, funciona sin conexión', 'خاص ويعمل دون اتصال'],
      'other.account': ['Sign in with an account', 'Se connecter avec un compte', 'Acceder con una cuenta', 'تسجيل الدخول بحساب'],
      'other.later': ['Skip for now', 'Passer pour l’instant', 'Omitir por ahora', 'تخطَّ الآن'],
      'free.s': ['Your prompts may be kept to improve them.', 'Tes messages peuvent être conservés pour les améliorer.', 'Tus mensajes pueden conservarse para mejorarlos.', 'قد يُحتفظ بطلباتك لتحسين هذه النماذج.'],
      'free.ack': ['I understand', 'J’ai compris', 'Entendido', 'أفهم ذلك'],
      'free.fail': ['Free models couldn’t be turned on.', 'Impossible d’activer les modèles gratuits.', 'No se pudieron activar los modelos gratuitos.', 'تعذّر تفعيل النماذج المجانية.'],
      'key.t': ['Add your API key', 'Ajoute ta clé API', 'Añade tu clave API', 'أضف مفتاح API'],
      'key.what': ['It is a secret code given by an AI service. With it, you don’t need a Kybernos account.', 'C’est un code secret donné par un service d’IA. Avec elle, tu n’as pas besoin de compte Kybernos.', 'Es un código secreto que te da un servicio de IA. Con ella, no necesitas una cuenta de Kybernos.', 'إنه رمز سري تمنحك إياه خدمة ذكاء اصطناعي. وبه لا تحتاج إلى حساب Kybernos.'],
      'key.pay': ['Note: the AI service charges you for what you use.', 'Attention : le service d’IA te fait payer l’usage.', 'Atención: el servicio de IA te cobra por el uso.', 'تنبيه: تحاسبك خدمة الذكاء الاصطناعي على الاستخدام.'],
      'key.more': ['Other', 'Autre', 'Otro', 'أخرى'],
      'key.where': ['Where do I find my key?', 'Où trouver ma clé ?', '¿Dónde encuentro mi clave?', 'أين أجد مفتاحي؟'],
      'key.signin': ['Sign in instead', 'Plutôt me connecter', 'Prefiero iniciar sesión', 'أفضّل تسجيل الدخول'],
      'key.s': ['The key stays on this computer.', 'La clé reste sur cet ordinateur.', 'La clave se queda en este equipo.', 'يبقى المفتاح على هذا الحاسوب.'],
      'key.s.phone': ['The key stays in your Kybernos.', 'La clé reste dans ton Kybernos.', 'La clave se queda en tu Kybernos.', 'يبقى المفتاح داخل Kybernos الخاص بك.'],
      'key.ph': ['Paste your key here', 'Colle ta clé ici', 'Pega tu clave aquí', 'الصق مفتاحك هنا'],
      'key.save': ['Check and start', 'Vérifier et commencer', 'Comprobar y empezar', 'تحقّق وابدأ'],
      'key.checking': ['Checking…', 'Vérification…', 'Comprobando…', 'جارٍ التحقق…'],
      'key.anyway': ['Save without checking', 'Enregistrer sans vérifier', 'Guardar sin comprobar', 'احفظ دون تحقق'],
      'key.err.format': ['That doesn’t look like a key.', 'Ça ne ressemble pas à une clé.', 'Eso no parece una clave.', 'هذا لا يبدو مفتاحًا.'],
      'key.err.invalid': ['{name} refused this key.', '{name} a refusé cette clé.', '{name} rechazó esta clave.', 'رفض {name} هذا المفتاح.'],
      'key.err.denied': ['{name} refused access with this key.', '{name} refuse l’accès avec cette clé.', '{name} deniega el acceso con esta clave.', 'رفض {name} الوصول بهذا المفتاح.'],
      'key.err.unreach': ['{name} couldn’t be reached.', '{name} est injoignable.', 'No se pudo contactar con {name}.', 'تعذّر الوصول إلى {name}.'],
      'key.err.fail': ['The key couldn’t be saved.', 'La clé n’a pas pu être enregistrée.', 'No se pudo guardar la clave.', 'تعذّر حفظ المفتاح.'],
      'key.settings': ['Add it in Settings', 'L’ajouter dans les Réglages', 'Añadirla en Ajustes', 'أضفه في الإعدادات'],
      'prov.more': ['Other providers', 'Autres fournisseurs', 'Otros proveedores', 'مزودون آخرون'],
      'prov.other': ['Other', 'Autre', 'Otro', 'آخر'],
      'prov.search': ['Search providers', 'Chercher un fournisseur', 'Buscar proveedores', 'ابحث عن مزود'],
      'prov.none': ['No provider matches.', 'Aucun fournisseur ne correspond.', 'Ningún proveedor coincide.', 'لا يوجد مزود مطابق.'],
      'loc.t': ['A model on this computer', 'Un modèle sur cet ordinateur', 'Un modelo en este equipo', 'نموذج على هذا الحاسوب'],
      'loc.s': ['Private and free. The download can take a while.', 'Privé et gratuit. Le téléchargement peut prendre un moment.', 'Privado y gratuito. La descarga puede tardar.', 'خاص ومجاني. قد يستغرق التنزيل بعض الوقت.'],
      'loc.reco': ['Suggested for this computer: {id}, {gb} GB', 'Conseillé pour cet ordinateur : {id}, {gb} Go', 'Sugerido para este equipo: {id}, {gb} GB', 'المقترح لهذا الحاسوب: {id}، ‏{gb} غيغابايت'],
      'loc.use': ['Use {id}', 'Utiliser {id}', 'Usar {id}', 'استخدم {id}'],
      'loc.install': ['Download {id}', 'Télécharger {id}', 'Descargar {id}', 'نزّل {id}'],
      'loc.settings': ['Open model settings', 'Ouvrir les réglages des modèles', 'Abrir ajustes de modelos', 'افتح إعدادات النماذج'],
      'loc.noengine': ['Install Ollama first, then come back.', 'Installe d’abord Ollama, puis reviens.', 'Instala primero Ollama y vuelve.', 'ثبّت Ollama أولًا ثم عد.'],
      'loc.ins': ['Downloading {id}', 'Téléchargement de {id}', 'Descargando {id}', 'جارٍ تنزيل {id}'],
      'loc.wait': ['Continue while it downloads', 'Continuer pendant le téléchargement', 'Seguir mientras descarga', 'تابع أثناء التنزيل'],
      'loc.fail': ['The download didn’t finish.', 'Le téléchargement n’a pas abouti.', 'La descarga no terminó.', 'لم يكتمل التنزيل.'],
      'loc.busy': ['Another download is running.', 'Un autre téléchargement est en cours.', 'Hay otra descarga en curso.', 'هناك تنزيل آخر قيد التشغيل.'],
      'loc.connect': ['The model couldn’t be connected.', 'Le modèle n’a pas pu être connecté.', 'No se pudo conectar el modelo.', 'تعذّر ربط النموذج.'],
      'conn.key': ['{name} key', 'Clé {name}', 'Clave de {name}', 'مفتاح {name}'],
      'conn.local': ['{id} on this computer', '{id} sur cet ordinateur', '{id} en este equipo', '{id} على هذا الحاسوب'],
      'conn.later': ['Later', 'Plus tard', 'Más tarde', 'لاحقًا'],
      'field.t': ['What do you do?', 'Tu fais quoi ?', '¿A qué te dedicas?', 'ماذا تعمل؟'],
      'field.s': ['Choose your theme. You can change it any time.', 'Choisis ton thème. Tu peux le changer quand tu veux.', 'Elige tu tema. Puedes cambiarlo cuando quieras.', 'اختر سمتك. يمكنك تغييرها متى شئت.'],
      'field.own': ['Write my answer', 'Écrire ma réponse', 'Escribir mi respuesta', 'أكتب إجابتي'],
      'field.base': ['The basic theme', 'Le thème de base', 'El tema básico', 'السمة الأساسية'],
      'field.own.ph': ['For example: architecture, journalism…', 'Par exemple : architecture, journalisme…', 'Por ejemplo: arquitectura, periodismo…', 'مثلًا: الهندسة المعمارية، الصحافة…'],
      'think': ['Kaby is looking…', 'Kaby regarde…', 'Kaby lo está mirando…', 'Kaby يبحث…'],
      'offer.t': ['That sounds close to {name}.', 'Ça ressemble à {name}.', 'Se parece a {name}.', 'يبدو هذا قريبًا من {name}.'],
      'offer.use': ['Use {name}', 'Prendre {name}', 'Usar {name}', 'استخدم {name}'],
      'offer.keep': ['Keep it general', 'Rester général', 'Mantenerlo general', 'أبقِه عامًا'],
      'look.wait': ['I’m looking at what is public about {domain}…', 'Je regarde ce qui est public sur {domain}…', 'Miro lo que es público sobre {domain}…', 'أبحث عمّا هو منشور عن {domain}…'],
      'look.found': ['Here is what I found. Is that you?', 'Voilà ce que j’ai trouvé. C’est bien toi ?', 'Esto es lo que encontré. ¿Eres tú?', 'هذا ما وجدته. هل هذا أنت؟'],
      'look.none': ['I found nothing clear about {domain}. Tell me what you do, in your own words.', 'Je n’ai rien trouvé de clair sur {domain}. Dis-moi ce que tu fais, avec tes mots.', 'No encontré nada claro sobre {domain}. Cuéntame a qué te dedicas, con tus palabras.', 'لم أجد شيئًا واضحًا عن {domain}. أخبرني بما تعمل، بكلماتك.'],
      'look.name': ['Name', 'Nom', 'Nombre', 'الاسم'],
      'look.role': ['Role', 'Poste', 'Puesto', 'المنصب'],
      'look.org': ['Company', 'Entreprise', 'Empresa', 'الشركة'],
      'look.field': ['Field', 'Métier', 'Sector', 'المجال'],
      'look.src': ['Sources: {list}. Nothing is kept until you confirm.', 'Sources : {list}. Rien n’est gardé tant que tu n’as pas validé.', 'Fuentes: {list}. No se guarda nada hasta que lo confirmes.', 'المصادر: {list}. لا يُحفظ شيء حتى تؤكّد.'],
      'look.ok': ['Confirm', 'Valider', 'Confirmar', 'تأكيد'],
      'look.fix': ['Correct it', 'Corriger', 'Corregir', 'تصحيح'],
      'look.no': ['That’s not me', 'Ce n’est pas moi', 'No soy yo', 'ليس أنا'],
      'desc.ask': ['Tell me about your work: what you do, for whom, and what takes you the most time.', 'Explique-moi ton activité : ce que tu fais, pour qui, et ce qui te prend le plus de temps.', 'Cuéntame tu actividad: qué haces, para quién y qué te lleva más tiempo.', 'حدّثني عن عملك: ماذا تفعل، ولمن، وما الذي يأخذ أكثر وقتك.'],
      'desc.ph': ['For example: I run a bakery in Nantes with six staff', 'Par exemple : je tiens une boulangerie à Nantes, 6 salariés', 'Por ejemplo: tengo una panadería en Valencia con seis empleados', 'مثلًا: أدير مخبزًا في الدار البيضاء مع ستة موظفين'],
      'desc.list': ['I’d rather pick from a list', 'Je préfère choisir dans une liste', 'Prefiero elegir de una lista', 'أفضّل الاختيار من قائمة'],
      'desc.right': ['Is that right?', 'C’est bien ça ?', '¿Es así?', 'هل هذا صحيح؟'],
      'desc.yes': ['Yes, that’s it', 'Oui, c’est ça', 'Sí, eso es', 'نعم، هذا صحيح'],
      'desc.no': ['Not quite', 'Pas tout à fait', 'No del todo', 'ليس تمامًا'],
      'goal.t': ['What would you like to start with?', 'Par quoi veux-tu commencer ?', '¿Por dónde quieres empezar?', 'بماذا تودّ أن تبدأ؟'],
      'goal.own': ['Your own goal', 'Ton propre objectif', 'Tu propio objetivo', 'هدفك الخاص'],
      'goal.own.ph': ['Write your goal', 'Écris ton objectif', 'Escribe tu objetivo', 'اكتب هدفك'],
      'goal.suggested': ['Suggested', 'Suggéré', 'Sugerido', 'مقترح'],
      'kit.s': ['Here’s what I’d add. Nothing is added until you tap.', 'Voici ce que j’ajouterais. Rien n’est ajouté sans ton accord.', 'Esto es lo que añadiría. Nada se añade hasta que toques.', 'هذا ما أقترح إضافته. لا يُضاف شيء قبل أن تضغط.'],
      'kit.title': ['{name} kit', 'Kit {name}', 'Kit de {name}', 'حزمة {name}'],
      'kit.title0': ['Starter kit', 'Kit de départ', 'Kit inicial', 'حزمة البداية'],
      'kit.see': ['See what I’ll add', 'Voir ce que j’ajouterai', 'Ver lo que añadiré', 'اعرض ما سأضيفه'],
      'kit.hide': ['Hide', 'Masquer', 'Ocultar', 'إخفاء'],
      'kit.load': ['Checking what you already have…', 'Je vérifie ce que tu as déjà…', 'Comprobando lo que ya tienes…', 'أتحقق مما لديك…'],
      'kit.skill': ['Skill from {src}', 'Compétence de {src}', 'Habilidad de {src}', 'مهارة من {src}'],
      'kit.skill0': ['Skill', 'Compétence', 'Habilidad', 'مهارة'],
      'kit.team': ['Agent team', 'Équipe d’agents', 'Equipo de agentes', 'فريق وكلاء'],
      'kit.auto': ['Automation, {when}. Off until you switch it on.', 'Automatisation, {when}. Éteinte tant que tu ne l’actives pas.', 'Automatización, {when}. Apagada hasta que la actives.', 'أتمتة، {when}. متوقفة حتى تفعّلها.'],
      'kit.have': ['Already installed', 'Déjà installé', 'Ya instalado', 'مثبّت مسبقًا'],
      'kit.apps': ['Suggested apps, never connected for you', 'Apps suggérées, jamais connectées à ta place', 'Apps sugeridas, nunca conectadas por ti', 'تطبيقات مقترحة، لا تُربط نيابة عنك'],
      'kit.guid': ['How Kaby works for you', 'Comment Kaby travaille pour toi', 'Cómo trabaja Kaby para ti', 'كيف يعمل Kaby لأجلك'],
      'kit.guid.note': ['A working instruction, not a guarantee. Edit or remove it in Settings, under your Kybernos account.', 'Une consigne de travail, pas une garantie. À modifier ou retirer dans Réglages, sur ton compte Kybernos.', 'Una instrucción de trabajo, no una garantía. Edítala o quítala en Ajustes, en tu cuenta Kybernos.', 'تعليمات عمل وليست ضمانًا. عدّلها أو احذفها من الإعدادات ضمن حساب Kybernos.'],
      'kit.empty': ['Nothing extra to add for this one.', 'Rien à ajouter pour ce choix.', 'No hay nada que añadir para esto.', 'لا شيء إضافي لهذا الاختيار.'],
      'kit.run': ['Run this task', 'Lancer cette tâche', 'Ejecutar esta tarea', 'شغّل هذه المهمة'],
      'kit.other': ['Type another task', 'Écrire une autre tâche', 'Escribir otra tarea', 'اكتب مهمة أخرى'],
      'kit.other.ph': ['Write your first task', 'Écris ta première tâche', 'Escribe tu primera tarea', 'اكتب مهمتك الأولى'],
      'task.t': ['It’s ready. What should I do for you first? Write it the way you would tell me.', 'C’est prêt. Qu’est-ce que je fais pour toi en premier ? Écris-le comme tu me le dirais.', 'Está listo. ¿Qué hago por ti primero? Escríbelo como me lo dirías.', 'كل شيء جاهز. ماذا أفعل لك أولًا؟ اكتبه كما تقوله لي.'],
      'task.ph': ['For example: answer this week’s quote requests', 'Par exemple : réponds aux demandes de devis de cette semaine', 'Por ejemplo: responde a las solicitudes de presupuesto de esta semana', 'مثلًا: ردّ على طلبات عروض الأسعار لهذا الأسبوع'],
      'task.ideas': ['Ideas to start with', 'Des idées pour commencer', 'Ideas para empezar', 'أفكار للبدء'],
      'kit.adding': ['Adding {i} of {n}…', 'Ajout {i} sur {n}…', 'Añadiendo {i} de {n}…', 'جارٍ إضافة {i} من {n}…'],
      'kit.failed': ['These couldn’t be added:', 'Ceux-ci n’ont pas pu être ajoutés :', 'No se pudieron añadir:', 'تعذّرت إضافة هذه العناصر:'],
      'kit.anyway': ['Continue without them', 'Continuer sans eux', 'Continuar sin ellos', 'تابع من دونها'],
      'kit.add': ['Add to my Kybernos', 'Ajouter à mon Kybernos', 'Añadir a mi Kybernos', 'أضِف إلى Kybernos'],
      'kit.added': ['Added.', 'Ajouté.', 'Añadido.', 'تمت الإضافة.'],
      'opening': ['Opening your chat…', 'J’ouvre ton chat…', 'Abriendo tu chat…', 'جارٍ فتح محادثتك…'],
      'nomodel.t': ['This chat can’t answer yet.', 'Ce chat ne peut pas encore répondre.', 'Este chat aún no puede responder.', 'لا يمكن لهذه المحادثة الرد بعد.'],
      'nomodel.free': ['Use free models', 'Utiliser les modèles gratuits', 'Usar modelos gratuitos', 'استخدم النماذج المجانية'],
      'nomodel.signin': ['Sign in', 'Me connecter', 'Iniciar sesión', 'تسجيل الدخول'],
      'nomodel.other': ['Other ways', 'Autres solutions', 'Otras opciones', 'طرق أخرى'],
      'skill.used': ['I used the skill « {name} ».', 'J’ai utilisé la compétence « {name} ».', 'Usé la habilidad « {name} ».', 'استخدمت المهارة « {name} ».'],
      'skill.used.n': ['I used the skills {names}.', 'J’ai utilisé les compétences {names}.', 'Usé las habilidades {names}.', 'استخدمت المهارات {names}.'],
      'skill.see': ['See my skills', 'Voir mes compétences', 'Ver mis habilidades', 'عرض مهاراتي'],
      'auto.t': ['Shall I do it again on my own?', 'Je le refais tout seul ?', '¿Lo vuelvo a hacer yo solo?', 'هل أكرّر ذلك وحدي؟'],
      'auto.s': ['« {name} », {when}. It stays off until you say yes, and it asks before sending anything.', '« {name} », {when}. Elle reste éteinte tant que tu ne dis pas oui, et elle demande avant d’envoyer quoi que ce soit.', '« {name} », {when}. Queda apagada hasta que digas que sí, y pregunta antes de enviar nada.', '« {name} »، {when}. تبقى متوقفة حتى توافق، وتسأل قبل إرسال أي شيء.'],
      'auto.yes': ['Yes, turn it on', 'Oui, active-la', 'Sí, actívala', 'نعم، فعّلها'],
      'auto.no': ['No thanks', 'Non merci', 'No, gracias', 'لا، شكرًا'],
      'auto.on': ['It’s on. You can stop it in Automations.', 'C’est activé. Tu peux l’arrêter dans Automatisations.', 'Está activada. Puedes pararla en Automatizaciones.', 'تم التفعيل. يمكنك إيقافها من الأتمتة.'],
      'auto.fail': ['I could not create it. Try again later from Automations.', 'Je n’ai pas pu la créer. Réessaie plus tard depuis Automatisations.', 'No pude crearla. Inténtalo luego desde Automatizaciones.', 'لم أتمكن من إنشائها. أعد المحاولة لاحقًا من الأتمتة.'],
      'about.hi': ['Tell me a little about you, so I can help from day one.', 'Parle-moi un peu de toi pour t’aider dès le premier jour.', 'Háblame un poco de ti para ayudarte desde el primer día.', 'حدّثني قليلًا عنك لأساعدك من اليوم الأول.'],
      'about.hi.s': ['I keep your answers in memory; you can erase them in Settings.', 'Je garde tes réponses en mémoire ; tu peux les effacer dans Réglages.', 'Guardo tus respuestas en memoria; puedes borrarlas en Ajustes.', 'أحتفظ بإجاباتك في الذاكرة، ويمكنك محوها من الإعدادات.'],
      'goal.many': ['Pick as many as you like.', 'Choisis-en autant que tu veux.', 'Elige tantos como quieras.', 'اختر ما تشاء.'],
      'ready.t': ['Kybernos account ready', 'Compte Kybernos prêt', 'Cuenta de Kybernos lista', 'حساب Kybernos جاهز'],
      'ready.say': ['Done, you’re signed in. I work with Kybernos’s models; you can change that any time.', 'C’est fait, tu es connecté. Je travaille avec les modèles de Kybernos ; tu peux en changer quand tu veux.', 'Listo, has iniciado sesión. Trabajo con los modelos de Kybernos; puedes cambiarlo cuando quieras.', 'تم، لقد سجّلت الدخول. أعمل بنماذج Kybernos، ويمكنك تغيير ذلك متى شئت.'],
      'ready.model': ['Model', 'Modèle', 'Modelo', 'النموذج'],
      'ready.auto': ['Auto', 'Auto', 'Auto', 'تلقائي'],
      'ready.reco': ['Recommended', 'Recommandé', 'Recomendado', 'موصى به'],
      'ready.key': ['Use another provider, with my key', 'Utiliser un autre fournisseur, avec ma clé', 'Usar otro proveedor, con mi clave', 'استخدام مزوّد آخر بمفتاحي'],
      'apps.g.mail': ['E-mail', 'E-mail', 'Correo', 'البريد'],
      'apps.g.cal': ['Calendar', 'Agenda', 'Agenda', 'التقويم'],
      'apps.g.field': ['For your work: {name}', 'Pour ton métier : {name}', 'Para tu trabajo: {name}', 'لعملك: {name}'],
      'apps.sub.gmail': ['Your e-mails', 'Tes e-mails', 'Tus correos', 'بريدك'],
      'apps.sub.outlook': ['Microsoft mail and calendar', 'E-mails et agenda Microsoft', 'Correo y agenda de Microsoft', 'بريد وتقويم Microsoft'],
      'apps.sub.googlecalendar': ['Your calendar', 'Ton agenda', 'Tu agenda', 'تقويمك'],
      'apps.sub.calendly': ['Your bookings', 'Tes prises de rendez-vous', 'Tus citas', 'مواعيدك'],
      'apps.via': ['Google or Microsoft will ask you to allow Composio, the service Kybernos uses to connect your apps. Kaby asks before sending anything.', 'Google ou Microsoft te demandera d’autoriser Composio, le service que Kybernos utilise pour relier tes apps. Kaby demande avant d’envoyer quoi que ce soit.', 'Google o Microsoft te pedirá que autorices a Composio, el servicio que Kybernos usa para conectar tus apps. Kaby pregunta antes de enviar nada.', 'ستطلب منك Google أو Microsoft السماح لـ Composio، الخدمة التي يستخدمها Kybernos لربط تطبيقاتك. يسأل Kaby قبل إرسال أي شيء.'],
      'apps.none': ['Continue without apps', 'Continuer sans apps', 'Continuar sin apps', 'متابعة دون تطبيقات'],
      'apps.n': ['Continue ({n})', 'Continuer ({n})', 'Continuar ({n})', 'متابعة ({n})'],
      'notify.say': ['I keep going when you step away: long tasks and automations.', 'Je continue quand tu t’éloignes : tâches longues et automatisations.', 'Sigo cuando te alejas: tareas largas y automatizaciones.', 'أواصل العمل حين تبتعد: المهام الطويلة والأتمتة.'],
      'notify.q': ['Shall I tell you when something is ready?', 'Je te préviens quand quelque chose est prêt ?', '¿Te aviso cuando algo esté listo?', 'هل أنبّهك حين يجهز شيء؟'],
      'notify.sample': ['Your summary of the week is ready.', 'Ton résumé de la semaine est prêt.', 'Tu resumen de la semana está listo.', 'ملخص أسبوعك جاهز.'],
      'notify.now': ['now', 'maintenant', 'ahora', 'الآن'],
      'notify.note': ['You can change it any time in your browser’s settings.', 'Modifiable à tout moment dans les réglages du navigateur.', 'Puedes cambiarlo cuando quieras en los ajustes del navegador.', 'يمكنك تغييره متى شئت من إعدادات المتصفح.'],
      'about.t': ['Tell Kaby about you', 'Parle de toi à Kaby', 'Cuéntale a Kaby sobre ti', 'أخبر Kaby عنك'],
      'about.s': ['All optional.', 'Tout est facultatif.', 'Todo es opcional.', 'كل ذلك اختياري.'],
      'about.site': ['Your website', 'Ton site web', 'Tu sitio web', 'موقعك الإلكتروني'],
      'about.profile': ['Public profile', 'Profil public', 'Perfil público', 'ملفك العام'],
      'about.words': ['Anything else?', 'Autre chose ?', '¿Algo más?', 'أي شيء آخر؟'],
      'about.save': ['Save', 'Enregistrer', 'Guardar', 'احفظ'],
      'about.learn': ['Also learn my business from these pages', 'Apprendre aussi mon métier à partir de ces pages', 'Aprender también mi negocio con estas páginas', 'تعرّف أيضًا على عملي من هذه الصفحات'],
      'about.learn.note': ['Kaby reads the public pages and proposes changes. Nothing is saved without you. A weekly check is added.', 'Kaby lit les pages publiques et propose des changements. Rien n’est enregistré sans toi. Un point hebdomadaire est ajouté.', 'Kaby lee las páginas públicas y propone cambios. Nada se guarda sin ti. Se añade una revisión semanal.', 'يقرأ Kaby الصفحات العامة ويقترح تغييرات. لا يُحفظ شيء دون موافقتك. تُضاف مراجعة أسبوعية.'],
      'about.no': ['Not now', 'Pas maintenant', 'Ahora no', 'ليس الآن'],
      'about.saved': ['Saved.', 'Enregistré.', 'Guardado.', 'تم الحفظ.'],
      'about.fail': ['That couldn’t be saved.', 'Impossible d’enregistrer.', 'No se pudo guardar.', 'تعذّر الحفظ.'],
      'plan.t': ['Need more models or credits?', 'Besoin de plus de modèles ou de crédits ?', '¿Necesitas más modelos o créditos?', 'هل تحتاج إلى نماذج أو أرصدة أكثر؟'],
      'plan.go': ['See plans', 'Voir les offres', 'Ver planes', 'اطّلع على الخطط'],
      'close': ['Close', 'Fermer', 'Cerrar', 'إغلاق'],
      'mode.code.t': ['Coding mode', 'Mode Code', 'Modo Código', 'وضع البرمجة'],
      'mode.bureau.t': ['Office mode', 'Mode Bureau', 'Modo Oficina', 'وضع المكتب'],
      'v.local.t': ['A model on this computer', 'Un modèle sur cet ordinateur', 'Un modelo en este ordenador', 'نموذج على هذا الحاسوب'],
      'nm.t': ['This chat can’t answer yet', 'Ce chat ne peut pas encore répondre', 'Este chat aún no puede responder', 'لا يمكن لهذه المحادثة أن تجيب بعد'],
      'nm.s.route': ['The model it uses, {route}, has no API key.', 'Le modèle qu’il utilise, {route}, n’a pas de clé API.', 'El modelo que usa, {route}, no tiene clave API.', 'النموذج الذي تستخدمه، {route}، بلا مفتاح API.'],
      'nm.s.generic': ['The model it uses has no API key.', 'Le modèle qu’il utilise n’a pas de clé API.', 'El modelo que usa no tiene clave API.', 'النموذج الذي تستخدمه بلا مفتاح API.'],
      'nm.field': ['API key for {route}', 'Clé API pour {route}', 'Clave API para {route}', 'مفتاح API لـ {route}'],
      'nm.save': ['Save the key', 'Enregistrer la clé', 'Guardar la clave', 'احفظ المفتاح'],
      'nm.saved': ['Key saved. Your message can go again.', 'Clé enregistrée. Ton message peut repartir.', 'Clave guardada. Tu mensaje puede volver a salir.', 'تم حفظ المفتاح. يمكن لرسالتك أن تنطلق من جديد.'],
      'nm.resend': ['Put my message back in the box', 'Remettre mon message dans la zone de saisie', 'Volver a poner mi mensaje en el cuadro', 'أعد رسالتي إلى مربع الكتابة'],
      'nm.resent': ['Your message is back in the box: press Enter.', 'Ton message est dans la zone de saisie : appuie sur Entrée.', 'Tu mensaje está en el cuadro: pulsa Intro.', 'رسالتك في مربع الكتابة: اضغط Enter.'],
      'nm.or': ['Or another way:', 'Ou autrement :', 'O de otra forma:', 'أو بطريقة أخرى:'],
      'nm.cloud': ['Sign in with Kybernos', 'Me connecter à Kybernos', 'Iniciar sesión en Kybernos', 'تسجيل الدخول إلى Kybernos'],
      'nm.connected.set': ['Connected: {model} is now this chat’s model. Your message can go again.', 'C’est connecté : {model} est maintenant le modèle de ce chat. Ton message peut repartir.', 'Conectado: {model} es ahora el modelo de este chat. Tu mensaje puede volver a salir.', 'تم الربط: أصبح {model} نموذج هذه المحادثة. يمكن لرسالتك أن تنطلق من جديد.'],
      'nm.connected': ['Connected. Pick the new model in the selector below, then send your message again.', 'C’est connecté. Choisis le nouveau modèle dans le sélecteur ci-dessous, puis renvoie ton message.', 'Conectado. Elige el nuevo modelo en el selector de abajo y reenvía tu mensaje.', 'تم الربط. اختر النموذج الجديد من القائمة أدناه ثم أعد إرسال رسالتك.'],
      'nm.none.t': ['No model to answer with yet', 'Pas encore de modèle pour répondre', 'Aún no hay un modelo para responder', 'لا يوجد نموذج للإجابة بعد'],
      'nm.none.s': ['Nothing here can answer until you sign in to Kybernos or add a model.', 'Rien ici ne peut répondre tant que tu ne te connectes pas à Kybernos ou que tu n’ajoutes pas un modèle.', 'Aquí nada puede responder hasta que inicies sesión en Kybernos o añadas un modelo.', 'لا شيء هنا يمكنه الإجابة حتى تسجّل الدخول إلى Kybernos أو تضيف نموذجًا.'],
      'nm.none.s.in': ['You are signed in, but no model is available to answer. Add one to start.', 'Tu es connecté, mais aucun modèle n’est disponible pour répondre. Ajoutes-en un pour commencer.', 'Has iniciado sesión, pero no hay ningún modelo disponible para responder. Añade uno para empezar.', 'لقد سجّلت الدخول، لكن لا يتوفر أي نموذج للإجابة. أضف نموذجًا للبدء.'],
      'nm.none.signin': ['Sign in to Kybernos', 'Me connecter à Kybernos', 'Iniciar sesión en Kybernos', 'تسجيل الدخول إلى Kybernos'],
      'nm.none.link': ['Connect the assistant', 'Relier l’assistant', 'Conectar el asistente', 'ربط المساعد'],
      'nm.none.add': ['Add a model', 'Ajouter un modèle', 'Añadir un modelo', 'إضافة نموذج'],
      'nm.down.t.down': ['The model isn’t answering right now', 'Le modèle ne répond pas pour le moment', 'El modelo no responde en este momento', 'النموذج لا يستجيب في الوقت الحالي'],
      'nm.down.s.down': ['Your message wasn’t answered. Try again in a moment, or pick another model in the selector below.', 'Ton message n’a pas reçu de réponse. Réessaie dans un instant, ou choisis un autre modèle dans le sélecteur ci-dessous.', 'Tu mensaje no recibió respuesta. Vuelve a intentarlo en un momento o elige otro modelo en el selector de abajo.', 'لم تتلقَّ رسالتك ردًا. حاول مجددًا بعد قليل، أو اختر نموذجًا آخر من المحدد أدناه.'],
      'nm.down.t.busy': ['The model is busy', 'Le modèle est très sollicité', 'El modelo está muy solicitado', 'النموذج مشغول حاليًا'],
      'nm.down.s.busy': ['Too many requests at once. Wait a little, then try again, or pick another model in the selector below.', 'Trop de demandes en même temps. Attends un peu puis réessaie, ou choisis un autre modèle dans le sélecteur ci-dessous.', 'Demasiadas solicitudes a la vez. Espera un poco y vuelve a intentarlo, o elige otro modelo en el selector de abajo.', 'طلبات كثيرة في وقت واحد. انتظر قليلًا ثم حاول مجددًا، أو اختر نموذجًا آخر من المحدد أدناه.'],
      'nm.down.t.cloud': ['Kybernos Cloud is temporarily unavailable', 'Kybernos Cloud est momentanément indisponible', 'Kybernos Cloud no está disponible por el momento', 'خدمة Kybernos Cloud غير متاحة مؤقتًا'],
      'nm.down.s.cloud': ['This is on our side, not about your credit. Pick another model, or try again later.', 'Cela vient de nous, pas de ton crédit. Choisis un autre modèle, ou réessaie plus tard.', 'El problema es nuestro, no de tu crédito. Elige otro modelo o inténtalo más tarde.', 'المشكلة من جهتنا وليست في رصيدك. اختر نموذجًا آخر أو حاول لاحقًا.'],
      'nm.down.t.key': ['The provider refused your API key', 'Le fournisseur a refusé ta clé API', 'El proveedor rechazó tu clave API', 'رفض المزوّد مفتاح API الخاص بك'],
      'nm.down.s.key': ['Check the key, or pick another model, then send your message again.', 'Vérifie la clé, ou choisis un autre modèle, puis renvoie ton message.', 'Revisa la clave o elige otro modelo y reenvía tu mensaje.', 'تحقّق من المفتاح أو اختر نموذجًا آخر، ثم أعد إرسال رسالتك.'],
      'nm.key.check': ['Check the key', 'Vérifier la clé', 'Revisar la clave', 'التحقق من المفتاح'],
      'nm.key.t': ['{name} refused your API key', '{name} a refusé ta clé API', '{name} rechazó tu clave API', 'رفض {name} مفتاح API الخاص بك'],
      'nm.key.s': ['Another model answered. Auto Mode leaves {name} out until you change this key.', 'Un autre modèle a répondu. Auto Mode écarte {name} tant que tu n’as pas changé cette clé.', 'Respondió otro modelo. Auto Mode deja fuera a {name} hasta que cambies esta clave.', 'أجاب نموذج آخر. يستبعد Auto Mode المزوّد {name} حتى تغيّر هذا المفتاح.'],
      'nm.down.t.gone': ['This model is no longer available', 'Ce modèle n’est plus disponible', 'Este modelo ya no está disponible', 'لم يعد هذا النموذج متاحًا'],
      'nm.down.s.gone': ['The provider does not serve it any more. Pick another model in the selector below, then send your message again.', 'Le fournisseur ne le propose plus. Choisis un autre modèle dans le sélecteur ci-dessous, puis renvoie ton message.', 'El proveedor ya no lo ofrece. Elige otro modelo en el selector de abajo y reenvía tu mensaje.', 'لم يعد المزوّد يوفّره. اختر نموذجًا آخر من المحدد أدناه ثم أعد إرسال رسالتك.'],
      'nm.down.t.quota': ['This provider has no quota left', 'Le quota de ce fournisseur est épuisé', 'No queda cuota en este proveedor', 'نفدت الحصة لدى هذا المزوّد'],
      'nm.down.s.quota': ['Nothing was charged elsewhere. Pick another model, or come back when the quota is renewed.', 'Rien n’a été facturé ailleurs. Choisis un autre modèle, ou reviens quand le quota est renouvelé.', 'No se ha cobrado nada en otro sitio. Elige otro modelo o vuelve cuando se renueve la cuota.', 'لم يُحتسب أي مبلغ في مكان آخر. اختر نموذجًا آخر أو عُد عند تجديد الحصة.'],
      'nm.down.pick': ['Pick another model', 'Choisir un autre modèle', 'Elegir otro modelo', 'اختيار نموذج آخر'],
      'mem.site': ['Website: {v}.', 'Site web : {v}.', 'Sitio web: {v}.', 'الموقع: {v}.'],
      'mem.profile': ['Profile: {v}.', 'Profil : {v}.', 'Perfil: {v}.', 'الملف الشخصي: {v}.'],
      'mem.words': ['In their own words: {v}', 'Dans ses mots : {v}', 'En sus palabras: {v}', 'بكلماته: {v}'],
      'mem.agents.prudent': ['Agents: careful, they prepare drafts and never send without approval.', 'Agents : prudents, ils préparent des brouillons et n’envoient rien sans accord.', 'Agentes: prudentes, preparan borradores y no envían nada sin aprobación.', 'الوكلاء: حذرون، يُعدّون مسودات ولا يرسلون شيئًا دون موافقة.'],
      'mem.agents.balanced': ['Agents: balanced, they ask before sending or spending.', 'Agents : équilibrés, ils demandent avant d’envoyer ou de dépenser.', 'Agentes: equilibrados, preguntan antes de enviar o gastar.', 'الوكلاء: متوازنون، يسألون قبل الإرسال أو الإنفاق.'],
      'mem.agents.auto': ['Agents: autonomous, they act on their own and notify.', 'Agents : autonomes, ils agissent seuls et préviennent.', 'Agentes: autónomos, actúan por su cuenta y avisan.', 'الوكلاء: مستقلون، يتصرفون بمفردهم ويُخطرون.'],
      'mem.job': ['Field of work: {job}.', 'Domaine : {job}.', 'Ámbito: {job}.', 'المجال: {job}.'],
      'mem.goals': ['Wants help with: {goals}.', 'Veut de l’aide pour : {goals}.', 'Quiere ayuda con: {goals}.', 'يريد المساعدة في: {goals}.'],
      'mem.mode': ['Prefers: {mode}.', 'Préfère : {mode}.', 'Prefiere: {mode}.', 'يفضّل: {mode}.'],
    }
    /** The wizard's first language: what the person already picked in the app, else the shell's, else English. */
    const kbObPickLang = (appChoice, shell) => {
      const fold = (v) => {
        if (typeof v !== 'string' || v === '') return null
        const base = v === 'kybernos' ? 'fr' : v.split(/[-_]/)[0].toLowerCase()
        return KB_OB_LANGS.some((l) => l.id === base) ? base : null
      }
      return fold(appChoice) || fold(shell) || 'en'
    }
    /** A text in a language, with {name} placeholders filled. A missing key answers the key itself. */
    const kbObText = (lang, key, vars) => {
      // exactly one of something has its own wording (`<key>1`) when the table holds one: « 1 model ready », not « 1 models ready » (A2-12)
      const one = vars !== undefined && vars !== null && vars.n === 1 && KB_OB_T[key + '1'] !== undefined
      const row = KB_OB_T[one ? key + '1' : key]
      if (row === undefined) return key
      const i = KB_OB_LANGS.findIndex((l) => l.id === lang)
      let out = row[i >= 0 && row[i] !== undefined ? i : 0]
      if (vars !== undefined && vars !== null) for (const k of Object.keys(vars)) out = out.split('{' + k + '}').join(String(vars[k]))
      return out
    }
    // The starter kit and the menu wording come from the domain packs (packages/kybernos-plugin/domains/*.json, checked by the host and served by
    // GET /kybernos/domains, see docs/dev/domain-packs.md): a field of work and the goals the person ticked in it. A skill is { source, name, d }
    // (`d` a text per language: the install route refuses a pair that does not exist), a team an id of the marketplace of this bundle
    // (KB_MARKET_TEAMS), `soon` the texts of what is planned and cannot be installed yet. The other languages read English.
    /** A pack text (`{ en, fr… }`) in a language: that language, else English, else nothing. */
    const kbObPackText = (lang, t) => (t !== null && t !== undefined && typeof t === 'object' ? (typeof t[lang] === 'string' ? t[lang] : (typeof t.en === 'string' ? t.en : '')) : '')
    const kbObPackOf = (packs, id) => (Array.isArray(packs) && typeof id === 'string' ? (packs.find((p) => p !== null && typeof p === 'object' && p.id === id) || null) : null)
    /** The goals of a pack that are in `ids`, in the pack's order (an id the pack does not know is ignored). */
    const kbObGoalsOf = (pack, ids) => (pack === null || !Array.isArray(pack.goals) || !Array.isArray(ids) ? [] : pack.goals.filter((g) => ids.indexOf(g.id) >= 0))
    /** The autonomy presets of the agents step, the least autonomous first. */
    const KB_OB_PRESETS = ['prudent', 'balanced', 'auto']
    /** The display mode a field starts from (its pack says: Development starts in code mode), and what its agents may do alone by default, with the pack's reason. */
    const kbObModeOf = (pack) => (pack !== null && pack !== undefined && KB_OB_MODES.indexOf(pack.mode) >= 0 ? pack.mode : 'bureau')
    const kbObAgentsOf = (pack) => (pack !== null && pack !== undefined && pack.agents !== null && typeof pack.agents === 'object' && KB_OB_PRESETS.indexOf(pack.agents.preset) >= 0
      ? { preset: pack.agents.preset, why: pack.agents.why !== undefined ? pack.agents.why : null } : { preset: 'balanced', why: null })
    /** « Learn my business » (host: learn-business.mjs): its id, its names, and the fields whose mail and calendar are never read. */
    const KB_OB_LEARN_ID = 'learn-my-business'
    const KB_OB_SENSITIVE = ['droit', 'sante']
    /** A skill's name as a person reads it: « draft-outreach » → « Draft outreach ». */
    const kbObSkillName = (name) => { const s = String(name === undefined || name === null ? '' : name).replace(/[-_]+/g, ' ').trim(); return s === '' ? '' : s.charAt(0).toUpperCase() + s.slice(1) }
    /** The kit of a field for some goals: their skills and teams, each once, in the goals' order, and what is planned. Empty for no pack or no goal. */
    const kbObKitOf = (pack, goalIds, hasOwnGoal) => {
      const kit = { skills: [], teams: [], autos: [], soon: [], learn: null }
      const seen = {}
      // « Learn my business » is offered with every field once a goal is ticked: it is not one of the pack's own automations (those are created switched off).
      if (pack !== null && pack !== undefined && (kbObGoalsOf(pack, goalIds).length > 0 || hasOwnGoal === true)) kit.learn = { id: KB_OB_LEARN_ID, sensitive: KB_OB_SENSITIVE.indexOf(pack.id) >= 0 }
      for (const g of kbObGoalsOf(pack, goalIds)) {
        for (const x of Array.isArray(g.skills) ? g.skills : []) if (seen['s ' + x.source + ' ' + x.name] !== true) { seen['s ' + x.source + ' ' + x.name] = true; kit.skills.push(x) }
        for (const id of Array.isArray(g.teams) ? g.teams : []) if (seen['t ' + id] !== true) { seen['t ' + id] = true; kit.teams.push(id) }
        for (const x of Array.isArray(g.automations) ? g.automations : []) if (seen['a ' + x.id] !== true) { seen['a ' + x.id] = true; kit.autos.push(x) }
        for (const x of Array.isArray(g.soon) ? g.soon : []) if (seen['x ' + kbObPackText('en', x)] !== true) { seen['x ' + kbObPackText('en', x)] = true; kit.soon.push(x) }
      }
      return kit
    }
    /**
     * The style a field asks for: the pack's own `theme`, one preset id (never a colour and never a display name), or null when the pack is silent,
     * carries something else than a non-empty string, or when there is no pack. The preset itself belongs to the theme bundle: this is a reference.
     */
    const kbObThemeOf = (pack) => (pack !== null && pack !== undefined && typeof pack.theme === 'string' && pack.theme.trim() !== '' ? pack.theme : null)
    /**
     * The seam the theme bundle publishes to apply a preset: the function, or null when nothing publishes it, when what is published is not a
     * function, or when reading it throws. Read inside try/catch — a missing bundle is the normal case, never an error the wizard could fail on.
     */
    const kbObThemeSeam = (w) => {
      try {
        const fn = w !== null && w !== undefined ? w.__KB_THEME_APPLY__ : null
        return typeof fn === 'function' ? fn : null
      } catch (e) { return null }
    }
    /**
     * Whether a field's look was applied: true only when the seam answers `{ ok: true }`, the only shape of the frozen wire this caller reads.
     * Awaiting a plain object is a no-op, so a synchronous stub passes; an absent seam, a throw, `{ ok: false }`, garbage or no answer are all false.
     * The id handed to the seam is the one the pack declares: the refusal of a store that would normalise it is a data bug, not a fallback here.
     */
    const kbObThemeApplied = async (w, id) => {
      const fn = kbObThemeSeam(w)
      if (fn === null) return false
      try {
        // The person's light or dark and font stay theirs: a field only brings its colour and shapes.
        const r = await fn(id, { keep: ['mode', 'fontText'] })
        return r !== null && r !== undefined && typeof r === 'object' && r.ok === true
      } catch (e) { return false }
    }
    /** The Theme plugin's seam (`window.__KB_THEMES__`), or null where no theme can be chosen. */
    const kbObThemes = (w) => {
      try {
        const t = w.__KB_THEMES__
        return t !== null && t !== undefined && t.v === 1 && typeof t.list === 'function' && typeof t.use === 'function' && typeof t.reloads === 'function' ? t : null
      } catch (e) { return null }
    }
    /** The theme an answer to the first question stands for: the trade theme of the field, else Assistant (« Something else », own words). */
    const kbObThemeFor = (themes, field) => (themes.list().some((t) => t.id === field && t.kind === 'trade') ? field : 'assistant')
    /**
     * Takes that theme whole, only when that does not draw the page again: the first run still has the answers to save and the first task to send.
     * False when there is no seam, the page would be drawn again, or the theme was refused; the caller then wears the field's colours alone.
     */
    const kbObThemeTaken = async (w, field) => {
      const themes = kbObThemes(w)
      if (themes === null) return false
      try {
        const id = kbObThemeFor(themes, field)
        if (themes.reloads(id) !== false) return false
        const r = await themes.use(id)
        return r !== null && r !== undefined && r.ok === true
      } catch (e) { return false }
    }
    /** Set for the tab once Assistant has been asked for: a choice that could not be kept never draws the page again twice. */
    const KB_OB_STARTED = 'kybernos.ob.assistant'
    /**
     * A new person on a computer starts in Assistant (owner, 2026-11-30). Asked before the first run opens, so that the theme picked there is taken
     * on the same page. Only a computer where nothing was ever chosen (`source` is « default »: neither a choice, the phone app, nor a touch screen).
     * True when the page is being drawn again; the first run then opens on that page. Never throws.
     */
    const kbObStartInAssistant = async (w) => {
      try {
        const root = w.document.documentElement
        if (root.getAttribute('data-kb-mode') !== 'complete' || root.getAttribute('data-kb-mode-source') !== 'default') return false
        if (w.sessionStorage.getItem(KB_OB_STARTED) !== null) return false
        // The display's seam is mounted by its own bundle, which may come a moment after this one.
        const seamNow = () => { const m = w.__KB_MODE__; return m !== null && m !== undefined && typeof m.set === 'function' && typeof m.state === 'function' ? m : null }
        for (let i = 0; i < 40 && seamNow() === null; i += 1) await new Promise((resolve) => w.setTimeout(resolve, 100))
        const seam = seamNow()
        if (seam === null) return false
        const now = seam.state()
        if (now.pref !== 'auto' || now.mode !== 'complete') return false
        w.sessionStorage.setItem(KB_OB_STARTED, '1')
        return (await seam.set('simple')) === true
      } catch (e) { return false }
    }
    /** Where the Theme plugin serves the photograph of each theme; « Something else » shows Assistant's. */
    const kbObCover = (packId) => '/kybernos-theme/covers/' + (packId === 'general' ? 'assistant' : encodeURIComponent(packId)) + '.jpg'
    /** A skill's one-line description in a language (its own language, else English). */
    const kbObSkillText = (lang, skill) => kbObPackText(lang, skill.d)
    /** A text for matching: lower case, no accents. */
    const kbObFold = (t) => (typeof t === 'string' ? t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() : '')
    /**
     * The field a sentence points to (« kiné en libéral à Lyon » → health): the pack whose keywords start the most words of the sentence (a longer
     * keyword counts a little more); a tie goes to the pack listed first. `null` when no keyword is found.
     */
    const kbObDomainFromText = (packs, text) => {
      const t = ' ' + kbObFold(text).replace(/[^a-z0-9' -]+/g, ' ') + ' '
      let best = null
      let top = 0
      for (const p of Array.isArray(packs) ? packs : []) {
        let score = 0
        for (const k of Array.isArray(p.keywords) ? p.keywords : []) if (t.indexOf(' ' + k) >= 0) score += k.length > 6 ? 2 : 1
        if (score > top) { top = score; best = p.id }
      }
      return best
    }
    /**
     * What a pack does to the Kybernos menu: the rows it hides. A field never renames the menu (owner, 2026-11-26: « Automations » had become
     * « Follow-ups »), so `labels` stays empty whatever the pack writes.
     */
    const kbObMenuOverlay = (pack, lang) => {
      const out = { labels: {}, hide: [] }
      if (pack === null || typeof pack !== 'object' || pack.menu === null || typeof pack.menu !== 'object') return out
      if (Array.isArray(pack.menu.hide)) out.hide = pack.menu.hide.filter((x) => typeof x === 'string')
      return out
    }
    /** The new-chat templates a pack puts first, read as the tiles of the Creations page (the other templates have no tile). */
    const KB_OB_HOME_TILE = { doc: 'documents', sheet: 'spreadsheets', slides: 'slides', image: 'images', video: 'av', website: 'websites', miniapp: 'miniapp' }
    /** The Creations tiles a field wants first, in its order (none for no pack). */
    const kbObTileOrder = (pack) => (pack !== null && pack !== undefined && Array.isArray(pack.home) ? pack.home.map((x) => KB_OB_HOME_TILE[x]).filter((x) => typeof x === 'string') : [])
    /** `defs` (each with an `id`) with the ids of `first` put first, in that order; the others keep theirs. A new array. */
    const kbObTileSort = (defs, first) => {
      const rank = (d) => { const i = first.indexOf(d.id); return i < 0 ? first.length : i }
      return defs.map((d, i) => [d, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0])
    }
    /**
     * What a field puts forward on a page: the `kind` ('skills' or 'connectors') of every goal of the pack, each once, those of the ticked goals first,
     * each with the name of the goal it comes from (in `lang`). A skill carries the pack's one-line text and whether this plugin ships it. At most `max`.
     */
    const kbObFieldItems = (pack, goalIds, lang, kind, max) => {
      if (pack === null || pack === undefined || !Array.isArray(pack.goals)) return []
      const ticked = Array.isArray(goalIds) ? goalIds : []
      const order = pack.goals.filter((g) => ticked.indexOf(g.id) >= 0).concat(pack.goals.filter((g) => ticked.indexOf(g.id) < 0))
      const out = []
      const seen = {}
      for (const g of order) {
        for (const x of Array.isArray(g[kind]) ? g[kind] : []) {
          const key = kind === 'skills' ? x.name : x
          if (seen[key] === true) continue
          seen[key] = true
          const base = { goal: kbObPackText(lang, g.name), ticked: ticked.indexOf(g.id) >= 0 }
          out.push(kind === 'skills' ? Object.assign({ source: x.source, name: x.name, d: kbObSkillText(lang, x), shipped: x.source === 'kybernos' }, base) : Object.assign({ app: x }, base))
        }
      }
      return out.slice(0, max)
    }
    /** The skills a field puts forward on the Skills page (see kbObFieldItems). */
    const kbObFieldSkills = (pack, goalIds, lang, max) => kbObFieldItems(pack, goalIds, lang, 'skills', typeof max === 'number' ? max : 8)
    /** The apps a field puts forward on the Connectors page (see kbObFieldItems). */
    const kbObFieldConnectors = (pack, goalIds, lang, max) => kbObFieldItems(pack, goalIds, lang, 'connectors', typeof max === 'number' ? max : 8)
    /** Whether an automation of a pack is already among the tasks (by name, in any language the pack writes it in). */
    const kbObAutoMade = (auto, names) => {
      const have = Array.isArray(names) ? names.map(kbObFold) : []
      return Object.keys(auto.name).some((l) => have.indexOf(kbObFold(auto.name[l])) >= 0)
    }
    /** The sentence kept in the person's memory about the field, the goals and the display mode, or null when none is known. `domain` and `goals` are names. */
    const kbObMemoryText = (lang, domain, goals, mode, extra) => {
      const parts = []
      if (typeof domain === 'string' && domain !== '') parts.push(kbObText(lang, 'mem.job', { job: domain }))
      if (Array.isArray(goals) && goals.length > 0) parts.push(kbObText(lang, 'mem.goals', { goals: goals.join(', ') }))
      if (typeof mode === 'string' && KB_OB_MODES.indexOf(mode) >= 0) parts.push(kbObText(lang, 'mem.mode', { mode: kbObText(lang, 'mode.' + mode + '.t') }))
      // What the person said about themselves (the « about you » step) and how much their agents may do alone: the agents read these lines.
      if (extra !== null && typeof extra === 'object') {
        if (typeof extra.site === 'string' && extra.site !== '') parts.push(kbObText(lang, 'mem.site', { v: extra.site }))
        if (typeof extra.profile === 'string' && extra.profile !== '') parts.push(kbObText(lang, 'mem.profile', { v: extra.profile }))
        if (typeof extra.words === 'string' && extra.words !== '') parts.push(kbObText(lang, 'mem.words', { v: extra.words }))
        if (KB_OB_PRESETS.indexOf(extra.agents) >= 0) parts.push(kbObText(lang, 'mem.agents.' + extra.agents))
        if (extra.audience === 'team') parts.push(kbObText(lang, 'mem.team'))
      }
      return parts.length > 0 ? parts.join(' ') : null
    }
    /** Where « Back » goes from a screen (null = nowhere). */
    /** Is that model already pulled on this machine? Ollama lists a model by name and adds « :latest » when none was given. Pure. */
    const kbObHasModel = (machine, id) => {
      const o = machine !== null && typeof machine === 'object' ? machine.ollama : null
      if (o === null || o === undefined || o.present !== true || !Array.isArray(o.models) || typeof id !== 'string' || id === '') return false
      const bare = (x) => String(x).replace(/:latest$/, '')
      return o.models.some((x) => x !== null && typeof x === 'object' && typeof x.id === 'string' && bare(x.id) === bare(id))
    }
    /** A pasted key as it will be sent: trimmed, one printable-ASCII string of 8 to 400 characters, or null. */
    const kbObKeyShape = (value) => {
      const clean = typeof value === 'string' ? value.trim() : ''
      return /^[\x21-\x7e]{8,400}$/.test(clean) ? clean : null
    }
    /** The provider a key's own prefix names, or null (« sk- » alone is OpenAI's and DeepSeek's: it names none). */
    const kbObProviderFromKey = (value) => {
      const v = typeof value === 'string' ? value.trim() : ''
      if (v.indexOf('sk-ant-') === 0) return 'anthropic'
      if (v.indexOf('AIza') === 0) return 'google'
      return null
    }
    /**
     * The providers the « Other providers » screen shows. Without a search: the free-quota ones, the popular ones (in the order of `popular`), then all
     * the others; with one, a single flat list of what matches by name or id. `list` is the catalogue of the models page (`{ id, nom, libre… }`).
     * @returns {Array<{id:'free'|'pop'|'all'|'res', items:object[]}>}
     */
    const kbObSections = (list, popular, query) => {
      const all = Array.isArray(list) ? list.filter((p) => p !== null && typeof p === 'object' && typeof p.id === 'string' && typeof p.nom === 'string') : []
      const q = typeof query === 'string' ? query.trim().toLowerCase() : ''
      if (q !== '') return [{ id: 'res', items: all.filter((p) => p.nom.toLowerCase().indexOf(q) >= 0 || p.id.indexOf(q) >= 0) }]
      const free = all.filter((p) => p.libre === true)
      const pop = (Array.isArray(popular) ? popular : []).map((id) => all.find((p) => p.id === id)).filter((p) => p !== undefined && p.libre !== true)
      const seen = new Set(free.concat(pop).map((p) => p.id))
      return [{ id: 'free', items: free }, { id: 'pop', items: pop }, { id: 'all', items: all.filter((p) => !seen.has(p.id)) }].filter((sec) => sec.items.length > 0)
    }
    /** Dark when the page behind the wizard is: the luminance of its background colour, `rgb(…)` or `rgba(…)`. */
    const kbObIsDark = (cssColor) => {
      const m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/.exec(String(cssColor))
      if (m === null || (m[4] !== undefined && Number(m[4]) === 0)) return null
      const lin = (v) => { const c = Number(v) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
      return 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]) < 0.18
    }
    /**
     * The failure that wants a model, read from the chat's nodes (`useChat((c) => c.nodes.valuesCache)`) and its
     * navigation (`c.navigation.current`): `{ turn, route, ref, prompt }` or null. Only the LATEST turn counts, so
     * the card is gone as soon as the person sends again, and back if that turn fails the same way. `route` and
     * `ref` are read from the engine's own sentence; either is null when the sentence is not the one expected.
     */
    const kbObNeedModel = (nodes, nav) => {
      if (!Array.isArray(nodes)) return null
      const turns = Array.isArray(nav) ? nav : []
      const last = turns.length > 0 ? turns[turns.length - 1] : null
      const lastTurn = last !== null && last !== undefined && typeof last.turn === 'number' ? last.turn : null
      let hit = null
      for (const n of nodes) {
        if (n === null || n === undefined || typeof n !== 'object' || n.kind !== 'turn-error' || n.data === null || typeof n.data !== 'object') continue
        if (n.data.code !== 'MISSING_CREDENTIAL') continue
        const turn = typeof n.data.turn === 'number' ? n.data.turn : null
        if (hit === null || (turn !== null && (hit.turn === null || turn >= hit.turn))) hit = { turn: turn, message: typeof n.data.message === 'string' ? n.data.message : '' }
      }
      if (hit === null) return null
      if (lastTurn !== null && hit.turn !== null && hit.turn < lastTurn) return null
      const m = /provider route "([^"\n]{1,80})"; its profile resolves ([A-Z][A-Z0-9_]{1,78}_API_KEY)\b/.exec(hit.message)
      return {
        turn: hit.turn,
        route: m === null ? null : m[1],
        ref: m === null ? null : m[2],
        prompt: last !== null && last !== undefined && typeof last.prompt === 'string' ? last.prompt : '',
      }
    }
    /**
     * The failure of a model that could not answer just now, read like `kbObNeedModel` from the chat's nodes and navigation: `{ turn, kind, prompt }` or null. `kind` is
     * 'key' when the provider refused the person's own key (kybernos-auto's `cles.mjs`),
     * 'cloud' when the supplier behind Kybernos Cloud turned the call away (kybernos-cloud's `cloud-unavailable.mjs`), 'busy' for the engine's rate-limit code and 'down' for its server code: how a 429 and a 502 of the Kybernos server come back (the engine prints their body as it
     * came). Only the LATEST turn counts, so the card is gone as soon as the person sends again, and back if that turn fails the same way.
     */
    const kbObModelDown = (nodes, nav) => {
      if (!Array.isArray(nodes)) return null
      const turns = Array.isArray(nav) ? nav : []
      const last = turns.length > 0 ? turns[turns.length - 1] : null
      const lastTurn = last !== null && last !== undefined && typeof last.turn === 'number' ? last.turn : null
      let hit = null
      for (const n of nodes) {
        if (n === null || n === undefined || typeof n !== 'object' || n.kind !== 'turn-error' || n.data === null || typeof n.data !== 'object') continue
        const kind = n.data.code === 'RATE_LIMIT' ? 'busy' : n.data.code === 'SERVER' ? 'down' : n.data.code === 'CLOUD_UNAVAILABLE' ? 'cloud' : n.data.code === 'KEY_REFUSED' ? 'key' : n.data.code === 'PROVIDER_QUOTA' ? 'quota' : n.data.code === 'MODEL_GONE' ? 'gone' : null
        if (kind === null) continue
        const turn = typeof n.data.turn === 'number' ? n.data.turn : null
        if (hit === null || (turn !== null && (hit.turn === null || turn >= hit.turn))) hit = { turn: turn, kind: kind }
      }
      if (hit === null) return null
      if (lastTurn !== null && hit.turn !== null && hit.turn < lastTurn) return null
      return { turn: hit.turn, kind: hit.kind, prompt: last !== null && last !== undefined && typeof last.prompt === 'string' ? last.prompt : '' }
    }
    /**
     * Whether the engine's shared model catalog (`ctx.modelDirectories.catalog.store.getSnapshot()`: `{ status, value: { groups: [{ id, models }] } | null }`)
     * holds NO model at all: the picker then says « No models available. » (the engine's own words, with nothing to do about it). Only a loaded list
     * can say so: a catalog that has not answered, or a value of another shape, is no verdict (false). It follows the LAST value, whatever the status, so a
     * reload after a credential changed does not make the card blink.
     */
    const kbObNoModel = (snapshot) => {
      if (snapshot === null || snapshot === undefined || typeof snapshot !== 'object') return false
      const value = snapshot.value
      if (value === null || value === undefined || typeof value !== 'object' || !Array.isArray(value.groups)) return false
      return value.groups.every((g) => g === null || g === undefined || typeof g !== 'object' || !Array.isArray(g.models) || g.models.length === 0)
    }
    /** « Every Friday, 17:00 » for the five cron fields of a pack's automation, in the wizard's four languages. Odd shapes read as the cron itself. */
    const kbObCronLabel = (lang, cron) => {
      const f = typeof cron === 'string' ? cron.split(' ') : []
      if (f.length !== 5 || !/^\d{1,2}$/.test(f[0]) || !/^\d{1,2}$/.test(f[1])) return typeof cron === 'string' ? cron : ''
      const days = (i) => kbObText(lang, 'day.' + i)
      const time = f[1].padStart(2, '0') + ':' + f[0].padStart(2, '0')
      const join = (d) => d + (lang === 'ar' ? '، ' : ', ') + time
      if (f[2] === '*' && f[3] === '*' && f[4] === '*') return join(days(7))
      if (f[2] === '*' && f[3] === '*' && f[4] === '1-5') return join(days(8))
      if (f[2] === '*' && f[3] === '*' && /^[0-6]$/.test(f[4])) return join(days(Number(f[4])))
      if (/^\d{1,2}$/.test(f[2]) && f[3] === '*' && f[4] === '*') return join(days(9).replace('{d}', f[2]))
      return cron
    }

    /* ── Colour: one accent per field, readable text in both themes */
    /** `a` mixed with `b` by `t` (0 to 1), as `#rrggbb`. */
    const kbObMix = (a, b, t) => {
      const parse = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
      const x = parse(a)
      const y = parse(b)
      return '#' + x.map((v, i) => Math.round(v * (1 - t) + y[i] * t).toString(16).padStart(2, '0')).join('')
    }
    const kbObLum = (hex) => {
      const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
      const p = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)))
      return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]
    }
    const kbObContrast = (a, b) => { const x = kbObLum(a); const y = kbObLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
    /** The accent as a TEXT colour on `surface`: moved toward white (dark surface) or black until it reaches 4.5:1. */
    const kbObInk = (accent, surface) => {
      const to = kbObLum(surface) < 0.4 ? '#ffffff' : '#000000'
      for (let i = 0; i <= 20; i += 1) { const c = kbObMix(accent, to, i / 20); if (kbObContrast(c, surface) >= 4.5) return c }
      return to
    }
    /** The surfaces the accent text sits on, per theme: the hardest one of each (the card, and the user's tinted background). */
    const KB_OB_SURFACE = { dark: '#3a3a37', light: '#eceef2' }
    /** The style rules of the fields of work: `--ob-accent` (the pack's colour), `--ob-solid` (white text reads on it), and the two text colours. */
    const kbObAccentCss = (packs) => (Array.isArray(packs) ? packs : [])
      .filter((p) => p !== null && typeof p === 'object' && /^[a-z][a-z0-9-]{1,23}$/.test(p.id) && /^#[0-9a-fA-F]{6}$/.test(p.accent))
      .map((p) => '.kb-ob [data-pack="' + p.id + '"],.kb-ob[data-field="' + p.id + '"]{--ob-accent:' + p.accent + ';--ob-solid:' + kbObInk(p.accent, '#ffffff') + ';--ob-on:#ffffff;--ob-ink-l:' + kbObInk(p.accent, KB_OB_SURFACE.light) + ';--ob-ink-d:' + kbObInk(p.accent, KB_OB_SURFACE.dark) + '}')
      .join('\n')

    /* ── The conversation */
    /** Whether the chat can answer: a way to a model is there, and an account brings at least one. */
    const kbObCanAnswer = (s) => {
      if (s.model === 'key' || s.model === 'local') return true
      if (s.model === 'cloud' || s.ready === 'cloud') return s.accountModels === null || s.accountModels === undefined || s.accountModels > 0
      return s.ready !== null && s.ready !== undefined
    }
    /** The first task Kaby proposes: the person's own words, else the starter of the first goal chosen, else of the pack's first goal. */
    const kbObStarterOf = (lang, pack, goalIds, ownWords) => {
      if (typeof ownWords === 'string' && ownWords.trim() !== '') return ownWords.trim()
      if (pack === null || pack === undefined || !Array.isArray(pack.goals)) return ''
      const g = kbObGoalsOf(pack, goalIds)[0] || pack.goals[0]
      return g === undefined || g === null ? '' : kbObPackText(lang, g.starter)
    }
    /**
     * The rows of the kit, each with its own switch: the skills of the goals (with their source), at most one agent team, the automations. `done` rows are
     * already installed and are never installed twice. The suggested apps are only named (`apps`): connecting one is the person's own act.
     */
    const kbObKitRows = (kit, installed, teams) => {
      const have = installed !== null && typeof installed === 'object' ? installed : {}
      const list = (v) => (Array.isArray(v) ? v : [])
      const rows = kit.skills.map((x) => ({ key: 's:' + x.name, kind: 'skill', item: x, done: list(have.skills).indexOf(x.name) >= 0 }))
      const team = list(teams).find((t) => t !== undefined && t !== null && kit.teams.indexOf(t.id) >= 0)
      if (team !== undefined) rows.push({ key: 't:' + team.id, kind: 'team', item: team, done: list(have.teams).indexOf(team.id) >= 0 })
      for (const x of kit.autos) rows.push({ key: 'a:' + x.id, kind: 'auto', item: x, done: kbObAutoMade(x, have.autos) })
      return rows
    }
    /** What a tap installs: the rows that are on and not already there. */
    const kbObKitTodo = (rows, off) => rows.filter((r) => r.done !== true && !(off !== null && off !== undefined && off.has(r.key)))
    /**
     * What the first run adds without showing it (owner, 2026-12-03): the field's skills and its agent team, which do nothing on their own and come off in
     * Settings. Never an automation: it would spend on its own, so Kaby offers it in the chat, switched off until the person says yes.
     */
    const kbObQuietTodo = (rows) => rows.filter((r) => r.done !== true && r.kind !== 'auto')
    /** Up to `max` first requests to offer under the free field: the person's own words, then the starters of their goals, then of the field's other goals. Each once. */
    const kbObTaskIdeas = (lang, pack, goalIds, ownWords, max) => {
      const out = []
      const push = (t) => { const v = typeof t === 'string' ? t.trim() : ''; if (v !== '' && out.indexOf(v) < 0) out.push(v) }
      push(ownWords)
      const goals = pack !== null && pack !== undefined && Array.isArray(pack.goals) ? pack.goals : []
      for (const g of kbObGoalsOf(pack, goalIds)) push(kbObPackText(lang, g.starter))
      for (const g of goals) push(kbObPackText(lang, g.starter))
      return out.slice(0, typeof max === 'number' ? max : 3)
    }
    /** Whether a chat has answered: one finished assistant step (`finalNode` is there) holding some text. Read from the chat's nodes (`c.nodes.valuesCache`). */
    const kbObAnswered = (nodes) => Array.isArray(nodes) && nodes.some((n) => n !== null && typeof n === 'object' && n.kind === 'assistant-step' && n.data !== null && typeof n.data === 'object' && n.data.finalNode !== undefined && n.data.finalNode !== null
      && Array.isArray(n.data.blocks) && n.data.blocks.some((b) => b !== null && typeof b === 'object' && b.kind === 'text' && typeof b.text === 'string' && b.text.trim() !== ''))
    /** What waits after the first answer, kept in the page's storage: `{ sid, step: 'about'|'plan', lang, field, account }`, or null. */
    const KB_OB_AFTER = 'kybernos.ob.after'
    const kbObAfterRead = (storage) => {
      try {
        const v = JSON.parse(storage.getItem(KB_OB_AFTER))
        return v !== null && typeof v === 'object' && typeof v.sid === 'string' && (v.step === 'auto' || v.step === 'about' || v.step === 'plan') ? v : null
      } catch (e) { return null }
    }
    const kbObAfterWrite = (storage, value) => { try { if (value === null) storage.removeItem(KB_OB_AFTER); else storage.setItem(KB_OB_AFTER, JSON.stringify(value)) } catch (e) { /* no storage: the cards are skipped */ } }
    /** The card after « about » (or null when nothing follows): the plan is offered once, only with an account, never in the phone app. */
    const kbObAfterNext = (value, phone) => {
      if (value !== null && value.step === 'auto') return { ...value, step: 'about', auto: null }
      return value !== null && value.step === 'about' && value.account === true && phone !== true ? { ...value, step: 'plan' } : null
    }
    /** The automation offered after the first answer: the kit's first one not made yet, off until the person says yes (owner, 2026-12-03). */
    const kbObAutoOffer = (item, lang) => {
      if (item === null || item === undefined || typeof item.cron !== 'string') return null
      const name = kbObPackText(lang, item.name)
      const prompt = kbObPackText(lang, item.prompt)
      return typeof name === 'string' && name !== '' && typeof prompt === 'string' && prompt !== '' ? { name: name, prompt: prompt, cron: item.cron } : null
    }
    /** The skills a chat used, from its tool calls (`skill`, with `name`): at most three, each once, the failed calls left out. Pure. */
    const kbObSkillsUsed = (nodes) => {
      const out = []
      if (!Array.isArray(nodes)) return out
      const visit = (b) => {
        if (b === null || typeof b !== 'object') return
        const head = typeof b.name === 'string' ? { name: b.name, args: b.argsRaw } : (b.call !== null && typeof b.call === 'object' ? { name: b.call.name, args: b.call.argsRaw } : null)
        if (head !== null && String(head.name).toLowerCase() === 'skill' && b.isError !== true) {
          let a = null
          try { a = JSON.parse(head.args) } catch (e) { a = null }
          const n = a !== null && typeof a === 'object' ? (typeof a.name === 'string' ? a.name : (typeof a.skill === 'string' ? a.skill : '')) : ''
          const clean = n.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60)
          if (clean !== '' && out.indexOf(clean) < 0 && out.length < 3) out.push(clean)
        }
        if (Array.isArray(b.subCalls)) for (const c of b.subCalls) visit(c)
      }
      for (const n of nodes) if (n !== null && typeof n === 'object' && n.kind === 'tool-call' && n.data !== null && typeof n.data === 'object') visit(n.data.root)
      return out
    }
    // KB-OB-CORE-END

    // KB-OB-UI-BEGIN
    // The first run is ONE conversation with Kaby: each question is a message, its choices sit under it and fold into a reply the person can
    // tap to change. Nothing is installed before the tap on the first task (or « Continue »). Every look lives in KB_OB_CSS (`kb-ob-`), no
    // inline style; the colour of a field comes from its pack through one generated rule per pack (kbObAccentCss).
    const KB_OB_SVG_NS = 'http://www.w3.org/2000/svg'
    const KB_OB_PACE_MS = 420
    /** Line icons on a 24 grid; the two solid marks are listed in KB_OB_SOLID. */
    const KB_OB_IC = {
      bug: 'M8 9h8v6a4 4 0 0 1-8 0zM9 9V7a3 3 0 0 1 6 0v2M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2',
      zap: 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z', clock: 'M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z', monitor: 'M2 3h20v14H2zM8 21h8M12 17v4',
      shield: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
      chevron: 'M9 6l6 6-6 6', check: 'M5 12.5l4.5 4.5L19 7.5', pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
      gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1-3-3-3.5-4.5-2.5S9 7 12 7zm0 0c1-3 3-3.5 4.5-2.5S15 7 12 7z',
      key: 'M15 4a5 5 0 1 1-4.6 7L4 17.5V20h3.5v-2.5H10V15h2l.4-1A5 5 0 0 1 15 4zM16 8h.01', cpu: 'M7 7h10v10H7zM10 10h4v4h-4zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
      mail: 'M4 6h16v12H4zM4 7l8 6 8-6', account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0',
      google: 'M20.3 11.1H12v3.1h4.9c-.5 2.2-2.4 3.5-4.9 3.5a5.7 5.7 0 1 1 3.7-10l2.3-2.3A9 9 0 1 0 12 21c5.2 0 8.7-3.6 8.7-8.8 0-.4-.1-.8-.1-1.1z',
      apple: 'M16.4 12.7c0-2.2 1.8-3.3 1.9-3.4a4 4 0 0 0-3.2-1.7c-1.3-.1-2.6.8-3.3.8s-1.7-.8-2.9-.8C7.4 7.6 5 9.1 5 12.9c0 1.1.2 2.3.6 3.4.6 1.600 2.600 5 4.6 4.9 1 0 1.700-.7 3-.7s1.900.7 3 .7c2-.1 3.700-3.100 4.200-4.700-3-1.100-4-2.700-4-3.800zM14.1 5.800c.7-.8 1.100-1.900 1-3-1 0-2.100.7-2.800 1.500-.6.7-1.100 1.800-1 2.900 1.100.1 2.100-.5 2.800-1.400z',
      doc: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01', slides: 'M3 5h18v11H3zM12 16v4M8 20h8', sheet: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
      dash: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z', video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3', grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z', send: 'M5 12h13M12 6l6 6-6 6',
      cap: 'M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5M22 9v6', heart: 'M12 20S4 15 4 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15 12 20 12 20z', house: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
      scales: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z', trend: 'M3 17l6-6 4 4 8-8M15 7h6v6', bag: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2', mega: 'M3 10v4h3l7 5V5l-7 5zM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11',
      code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16', wand: 'M4 20L15 9M15 3v3M21 9h-3M19.5 4.5l-2 2M11 4l1.5 1.5', users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
    }
    const KB_OB_SOLID = { google: true, apple: true }
    const kbObSvg = (doc, tag, attrs, kids) => {
      const el = doc.createElementNS(KB_OB_SVG_NS, tag)
      for (const k of Object.keys(attrs || {})) el.setAttribute(k, String(attrs[k]))
      for (const c of kids || []) if (c !== null) el.appendChild(c)
      return el
    }
    // <kb-kaby-faces>
    // Kaby's face (owner, 2026-11-27: « l'icône de Kaby devrait être paramétrable »): ONE component, inline SVG, no media file. `kaby` is the character born from the three dots of the mark;
    // the others are variants of it a person picks in Settings › Kaby (their ids are the host's list: kybernos-kaby-customisation kaby-host.mjs KABY_FACES, a test keeps the two equal), and a
    // person's own picture takes their place. Every variant keeps the three dots, fading downwards, on its left. The classic one takes the theme's colours (KB_OB_CSS, `.kb-kaby-classic`); a variant
    // keeps its own, read on a light and on a dark ground. Colours are attributes of the nodes, so a face reads even where the stylesheet is not.
    const KB_KABY_FACES = Object.freeze(['kaby', 'pebble', 'spark', 'night', 'sprout', 'scholar'])
    const KB_KABY_LOOK = Object.freeze({
      kaby: { body: '#1c1b19', ink: '#ffffff', mark: 'var(--dsw-alias-brand-kybernos,#f2372a)' },
      pebble: { body: '#0f8073', ink: '#ffffff', mark: '#ffffff' },
      spark: { body: '#c85a14', ink: '#ffffff', mark: '#ffffff' },
      night: { body: '#5b4bc4', ink: '#ffffff', mark: '#ffffff', extra: '#a89cf0' },
      sprout: { body: '#237a46', ink: '#ffffff', mark: '#ffffff', extra: '#7ccf8e' },
      scholar: { body: '#2360bd', ink: '#ffffff', mark: '#ffffff' },
    })
    /** The nodes of a drawn character, centred on 0 0 in a box of 92 (-46 to 46). An unknown id is the classic one. */
    const kbKabyDraw = (doc, face) => {
      const s = (tag, attrs, kids) => kbObSvg(doc, tag, attrs, kids)
      const id = KB_KABY_FACES.indexOf(face) >= 0 ? face : 'kaby'
      const L = KB_KABY_LOOK[id]
      const fill = (c, more) => Object.assign({ fill: c }, more)
      const line = (c, w, more) => Object.assign({ fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, more)
      const shape = (tag, cls, at, paint) => s(tag, Object.assign({ class: cls }, at, paint))
      const path = (cls, d, paint) => shape('path', cls, { d }, paint)
      const rect = (cls, x, y, width, height, rx, paint) => shape('rect', cls, { x, y, width, height, rx }, paint)
      const round = (cls, cx, cy, r, paint) => shape('circle', cls, { cx, cy, r }, paint)
      const eye = (x, y, w, h) => rect('kb-ob-k-eye', x, y, w, h, Math.min(w, h) / 2, fill(L.ink))
      const smile = (d) => path('kb-ob-k-smile', d, line(L.ink, 3))
      const cheeks = (colour, o) => [-16, 16].map((cx) => shape('ellipse', 'kb-ob-k-cheek', { cx, cy: 5, rx: 5, ry: 3 }, fill(colour, { opacity: o })))
      const dots = [[-12, 1], [0, 0.72], [12, 0.44]].map((d) => round('kb-ob-k-dot', -28, d[0], 2.7, fill(L.mark, { opacity: d[1] })))
      const shadow = shape('ellipse', 'kb-ob-k-shadow', { cx: 0, cy: 48, rx: 38, ry: 8 }, fill('#1c1b19', { opacity: 0.1 }))
      let back = []
      let body = rect('kb-ob-k-body', -40, -38, 80, 76, 32, fill(L.body))
      let front = []
      let face_ = []
      if (id === 'pebble') {
        body = round('kb-ob-k-body', 0, 0, 39, fill(L.body))
        face_ = cheeks(L.ink, 0.3).concat([round('kb-ob-k-eye', -11, -5, 5, fill(L.ink)), round('kb-ob-k-eye', 11, -5, 5, fill(L.ink)), path('kb-ob-k-smile', 'M-10 8c1 13 19 13 20 0z', fill(L.ink))])
      } else if (id === 'spark') {
        back = [path('kb-k-extra', 'M0 -31v-8', line(L.body, 4)), round('kb-k-extra', 0, -40.5, 5, fill(L.body))]
        body = rect('kb-ob-k-body', -39, -32, 78, 70, 28, fill(L.body))
        face_ = cheeks(L.ink, 0.3).concat([path('kb-ob-k-eye', 'M-16 -2c2-8 9-8 11 0', line(L.ink, 4)), path('kb-ob-k-eye', 'M5 -2c2-8 9-8 11 0', line(L.ink, 4)), smile('M-7 10c4 6 10 6 14 0')])
      } else if (id === 'night') {
        back = [path('kb-k-extra', 'M-40 -6C-40 -50 40 -50 40 -6', line(L.extra, 4))]
        body = rect('kb-ob-k-body', -37, -33, 74, 70, 30, fill(L.body))
        front = [rect('kb-k-extra', -45, -13, 9, 25, 4.5, fill(L.extra)), rect('kb-k-extra', 36, -13, 9, 25, 4.5, fill(L.extra))]
        face_ = [eye(-14, -7, 8, 8), eye(7, -7, 8, 8), smile('M-5 10c3 3 7 3 10 0')]
      } else if (id === 'sprout') {
        back = [path('kb-k-extra', 'M0 -31v-8', line(L.extra, 3)), path('kb-k-extra', 'M0 -37c3-9 13-11 20-7-4 8-13 11-20 7z', fill(L.extra)), path('kb-k-extra', 'M0 -36c-3-6-10-8-16-6 3 6 10 9 16 6z', fill(L.extra))]
        body = path('kb-ob-k-body', 'M0 -33C24 -33 39 -9 39 11C39 29 22 38 0 38C-22 38 -39 29 -39 11C-39 -9 -24 -33 0 -33Z', fill(L.body))
        face_ = cheeks(L.extra, 0.6).concat([eye(-15, -6, 7, 11), path('kb-k-extra', 'M7 1c2-6 10-6 12 0', line(L.ink, 3.5)), smile('M-7 11c4 5 10 5 14 0')])
      } else if (id === 'scholar') {
        body = rect('kb-ob-k-body', -39, -36, 78, 74, 20, fill(L.body))
        face_ = [round('kb-k-extra', -12, -3, 10, line(L.ink, 3)), round('kb-k-extra', 12, -3, 10, line(L.ink, 3)), path('kb-k-extra', 'M-2 -5h4', line(L.ink, 3)), round('kb-ob-k-eye', -12, -3, 3, fill(L.ink)), round('kb-ob-k-eye', 12, -3, 3, fill(L.ink)), smile('M-6 13c3 4 9 4 12 0')]
      } else {
        body = rect('kb-ob-k-body', -40, -38, 80, 76, 32, fill(L.body, { stroke: L.mark, 'stroke-opacity': 0.35, 'stroke-width': 3 }))
        front = [path('kb-ob-k-gloss', 'M-22 -29c13-5 31-5 44 0', line(L.ink, 3, { 'stroke-opacity': 0.28 }))]
        face_ = cheeks(L.mark, 0.45).concat([eye(-15, -9, 7, 11), eye(8, -9, 7, 11), smile('M-7 10c4 5 10 5 14 0')])
      }
      return [shadow].concat(back, [body], front, dots, [s('g', { transform: 'translate(4 0)' }, face_)])
    }
    /** Kaby as the person set it up: `{ name, face, portrait }` (portrait = the address of their own picture, or null). With nothing set, or no such bundle, the classic character called Kaby. */
    const kbKabyWho = () => {
      const p = typeof kbKabyMe === 'function' ? kbKabyMe() : null
      const url = p !== null && p.portrait !== null && typeof p.portrait === 'object' && typeof p.portrait.url === 'string' ? p.portrait.url : null
      return { name: p === null ? 'Kaby' : p.name, face: p !== null && KB_KABY_FACES.indexOf(p.character) >= 0 ? p.character : 'kaby', portrait: url }
    }
    let kbKabyClips = 0
    /** Kaby at (x, y): the person's own picture in a round, else the drawn character. `who` = { face, portrait }; left out, the person's Kaby now. */
    const kbObKaby = (doc, x, y, scale, who) => {
      const s = (tag, attrs, kids) => kbObSvg(doc, tag, attrs, kids)
      const w = who !== undefined && who !== null ? who : kbKabyWho()
      let inner
      let kind = ''
      if (typeof w.portrait === 'string' && w.portrait !== '') {
        const clip = 'kb-kaby-clip-' + (++kbKabyClips)
        inner = [s('defs', {}, [s('clipPath', { id: clip }, [s('circle', { cx: 0, cy: 0, r: 40 })])]),
          s('image', { class: 'kb-k-picture', href: w.portrait, x: -40, y: -40, width: 80, height: 80, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#' + clip + ')' }),
          s('circle', { class: 'kb-k-ring', cx: 0, cy: 0, r: 41.5, fill: 'none', stroke: 'var(--dsw-alias-brand-kybernos,#f2372a)', 'stroke-opacity': 0.55, 'stroke-width': 3 })]
      } else {
        inner = kbKabyDraw(doc, w.face)
        kind = KB_KABY_FACES.indexOf(w.face) > 0 ? '' : ' kb-kaby-classic'
      }
      return s('g', { transform: 'translate(' + x + ' ' + y + ') scale(' + scale + ')' }, [s('g', { class: 'kb-ob-bob' + kind }, inner)])
    }
    /** An <svg> of Kaby, `size` px square (left out, it fills its box). */
    const kbKabySvg = (doc, who, size) => kbObSvg(doc, 'svg', Object.assign({ class: 'kb-kaby-face', viewBox: '-46 -46 92 92', 'aria-hidden': 'true', focusable: 'false' }, typeof size === 'number' ? { width: size, height: size } : {}), [kbObKaby(doc, 0, 0, 1, who)])
    // The other bundles show the same face (the chat's strip, the writing animation, Settings › Kaby): they re-read it on `kb-kaby-profile`.
    try {
      if (typeof window !== 'undefined') window.__KB_KABY_FACE__ = Object.freeze({ v: 1, ids: () => KB_KABY_FACES.slice(), who: kbKabyWho, group: kbObKaby, svg: kbKabySvg })
    } catch (e) { /* outside a browser */ }
    // </kb-kaby-faces>

    const kbObMount = (env) => {
      const doc = env.document
      const win = env.window
      const S = {
        lang: 'en', dark: false, phone: false, standalone: false, kitOnly: false, firstRun: false, splash: false,
        history: [], view: null, typing: false, drawn: new Set(),
        ready: null, hasCloud: false, hasLocal: false, machine: null, social: null, siNote: null, appAccount: false,
        model: null, conn: null, accountEmail: null, accountModels: null, memoryId: null, saved: {},
        packs: [], field: null, customField: '', fieldAnswered: false,
        goals: [], customGoal: '', goalAnswered: false, suggestion: null, kitGeneral: false, mode: null, agents: null, theme: null,
        installed: null, off: new Set(), kitOpen: false, ownTask: false, taskDraft: '', task: '', progress: null, failed: [], added: false, pending: null,
        ownField: false, ownGoal: false, fieldDraft: '', goalDraft: '',
        audience: null, online: false, onlineBusy: false, onlineNote: null, listMode: false, notifyAnswered: false, signedCard: false, apps: null, appState: {}, appsAnswered: false, keysAdded: [], notify: null, lookup: null, lookDomain: '', lookMiss: false, describe: false, aboutDraft: '', understood: null,
        mailDraft: '', signing: false, emailCode: false, legal: null, keyDraft: '', keyMsg: null, provider: 'anthropic', provQuery: '', provList: null, provName: null, provDoc: null,
        pairing: null, copied: false, error: null, localId: null, job: null, localError: null, busy: false, picked: null, guidance: null,
      }
      let root = null
      let finished = false
      const timers = { poll: null, job: null, pace: null, splash: null, copy: null, apps: null }
      let keyHandler = null
      let faceHandler = null
      const stop = (name) => { if (timers[name] !== null) { win.clearTimeout(timers[name]); timers[name] = null } }
      const later = (name, fn, ms) => { stop(name); timers[name] = win.setTimeout(() => { timers[name] = null; fn() }, ms) }
      const wait = (ms) => new Promise((resolve) => win.setTimeout(resolve, ms))

      /* ── drawing helpers ── */
      const h = (tag, cls, text) => {
        const el = doc.createElement(tag)
        if (typeof cls === 'string' && cls !== '') el.className = cls
        if (typeof text === 'string') el.textContent = text
        return el
      }
      const add = (el, ...kids) => { for (const k of kids) if (k !== null && k !== undefined) el.appendChild(k); return el }
      const icon = (name, cls) => kbObSvg(doc, 'svg', { class: 'kb-ob-ic' + (KB_OB_SOLID[name] === true ? ' kb-ob-ic-solid' : '') + (cls !== undefined ? ' ' + cls : ''), viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, [kbObSvg(doc, 'path', { d: KB_OB_IC[name] || '' })])
      const brand = () => { const e = h('span', 'kb-ob-brand'); e.innerHTML = '<svg viewBox="' + KB_BRAND_VIEWBOX + '" aria-hidden="true">' + KB_BRAND_INNER + '</svg>'; return e }
      const button = (cls, label, onClick, ico) => {
        const b = h('button', cls)
        b.type = 'button'
        if (ico !== undefined && ico !== null) b.appendChild(icon(ico))
        b.appendChild(h('span', '', label))
        b.addEventListener('click', (ev) => { ev.preventDefault(); onClick(ev) })
        return b
      }
      const primary = (label, onClick, ico) => button('kb-ob-btn kb-ob-primary', label, onClick, ico)
      const second = (label, onClick, ico) => button('kb-ob-btn', label, onClick, ico)
      const link = (label, onClick) => button('kb-ob-link', label, onClick)
      const own = (label, onClick) => button('kb-ob-chip kb-ob-chip-own', label, onClick, 'pencil')
      const note = (text, kind) => { const p = h('p', 'kb-ob-note' + (kind !== undefined ? ' kb-ob-' + kind : ''), text); if (kind === 'bad') p.setAttribute('role', 'alert'); return p }
      const waiting = (text) => add(h('div', 'kb-ob-wait'), add(h('span', 'kb-ob-dots'), h('i'), h('i'), h('i')), h('span', '', text))
      const ext = (label, url) => { const a = h('a', 'kb-ob-link', label); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a }
      /** A line with a field and its button: the « own words » panels, the composer of the skipped screen. */
      const inline = (prop, label, placeholder, submitLabel, onSubmit, max) => {
        const f = h('form', 'kb-ob-inline')
        const input = h('input', 'kb-ob-input')
        input.type = 'text'
        input.value = S[prop]
        input.maxLength = max
        input.placeholder = placeholder
        input.setAttribute('aria-label', label)
        input.setAttribute('autocomplete', 'off')
        input.setAttribute('data-ob-first', prop)
        const go = h('button', 'kb-ob-btn kb-ob-primary')
        go.type = 'submit'
        go.appendChild(h('span', '', submitLabel))
        go.disabled = S[prop].trim() === ''
        input.addEventListener('input', () => { S[prop] = input.value; go.disabled = input.value.trim() === '' })
        f.addEventListener('submit', (ev) => { ev.preventDefault(); const v = S[prop].trim(); if (v !== '') onSubmit(v) })
        return add(f, input, go)
      }
      /** A multi-line field and its button: the first request, written as the person would say it. Enter sends, Shift+Enter makes a new line. */
      const composer = (prop, label, placeholder, submitLabel, onSubmit, max, opts) => {
        const ready = opts !== undefined && typeof opts.ready === 'function' ? opts.ready : () => S.installed !== null
        const f = h('form', 'kb-ob-composer')
        const input = h('textarea', 'kb-ob-input kb-ob-area')
        input.rows = 3
        input.value = S[prop]
        input.maxLength = max
        input.placeholder = placeholder
        input.setAttribute('aria-label', label)
        input.setAttribute('data-ob-first', prop)
        const go = h('button', 'kb-ob-btn kb-ob-primary')
        go.type = 'submit'
        go.appendChild(h('span', '', submitLabel))
        go.setAttribute('data-ob-first', opts !== undefined && typeof opts.id === 'string' ? opts.id : 'send')
        go.disabled = S[prop].trim() === '' || !ready()
        input.addEventListener('input', () => { S[prop] = input.value; go.disabled = input.value.trim() === '' || !ready() })
        input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); if (!go.disabled) f.requestSubmit ? f.requestSubmit() : go.click() } })
        f.addEventListener('submit', (ev) => { ev.preventDefault(); const v = S[prop].trim(); if (v !== '' && ready()) onSubmit(v) })
        return add(f, input, opts !== undefined && opts.middle ? opts.middle : null, add(h('div', 'kb-ob-send'), go, opts !== undefined && opts.beside ? opts.beside : null))
      }
      const checkbox = (label, checked, onChange) => {
        const l = h('label', 'kb-ob-check')
        const c = h('input', '')
        c.type = 'checkbox'
        c.checked = checked
        c.addEventListener('change', () => onChange(c.checked))
        return add(l, c, h('span', '', label))
      }

      /* ── the host ── */
      /** The sentence, with the name the person gave Kaby in its place. */
      const T = (key, vars) => { const said = kbObText(S.lang, key, vars); const mine = kbKabyWho().name; return typeof said === 'string' && mine !== 'Kaby' ? said.split('Kaby').join(mine) : said }
      const P = (t) => kbObPackText(S.lang, t)
      const call = async (path, method, body) => {
        try {
          const res = await env.fetch(path, { method: method, cache: 'no-store', headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
          return await res.json()
        } catch (e) { return null }
      }
      const reduced = () => { try { return win.matchMedia('(prefers-reduced-motion: reduce)').matches === true } catch (e) { return false } }
      const webUrl = (v) => (typeof v === 'string' && /^https?:\/\//.test(v) ? v : null)

      /* ── what is known ── */
      const pack = () => kbObPackOf(S.packs, S.field)
      const kitPack = () => (S.kitGeneral ? null : pack()) || kbObPackOf(S.packs, 'general')
      const kitGoals = () => {
        const p = kitPack()
        if (p === null) return []
        const mine = S.kitGeneral ? [] : kbObGoalsOf(p, S.goals).map((g) => g.id)
        return mine.length > 0 ? mine : p.goals.slice(0, 1).map((g) => g.id)
      }
      const kit = () => kbObKitOf(kitPack(), kitGoals(), false)
      const rows = () => kbObKitRows(kit(), S.installed, typeof KB_MARKET_TEAMS !== 'undefined' ? KB_MARKET_TEAMS : [])
      const rowName = (r) => (r.kind === 'skill' ? kbObSkillName(r.item.name) : (r.kind === 'team' ? r.item.name : P(r.item.name)))
      const assistantNow = () => { try { return doc.documentElement.getAttribute('data-kb-mode') === 'simple' } catch (e) { return false } }
      const fieldName = () => (S.customField !== '' ? S.customField : (pack() !== null ? P(pack().name) : ''))
      const goalName = () => (S.customGoal !== '' ? S.customGoal : kbObGoalsOf(pack(), S.goals).map((g) => P(g.title)).join(', '))
      const canAnswer = () => kbObCanAnswer(S)
      /** With a model, the person describes their work first; the list of fields is one tap away (the approved mockup, 2026-12-04). */
      const describing = () => canAnswer() && (S.describe === true || !S.listMode)

      /* ── moving through the conversation ── */
      const current = () => (S.history.length > 0 ? S.history[S.history.length - 1] : null)
      const advance = (turn) => {
        S.view = null
        if (current() !== turn) S.history.push(turn)
        if (turn === 'field' || turn === 'goal') loadApps()
        if (S.standalone || reduced()) { render(true); if (turn === 'kit') kitLoad(); return }
        S.typing = true
        render(false)
        later('pace', () => { S.typing = false; render(true); if (turn === 'kit') kitLoad() }, KB_OB_PACE_MS)
      }
      const next = () => advance(!S.fieldAnswered ? 'field' : (!S.goalAnswered ? 'goal' : (!S.appsAnswered && appsWorth() ? 'apps' : (!S.notifyAnswered && notifyWorth() ? 'notify' : 'kit'))))
      /** The account's card is on screen: a key added from it comes back to it. */
      const keyAside = () => current() === 'signin' && S.signedCard === true
      const show = (view) => { stop('poll'); S.view = view; S.siNote = null; render(true) }
      /** A reply pill tapped: the conversation goes back to that question, and what came after it is asked again. */
      const editTurn = (turn) => {
        if (S.progress !== null || finished) return
        const at = S.history.indexOf(turn)
        if (at < 0) return
        stop('poll'); stop('pace')
        S.history = S.history.slice(0, at + 1)
        for (const k of S.history.slice(at)) S.drawn.delete(k)
        S.typing = false
        S.view = null
        if (turn === 'signin' || turn === 'field') { S.fieldAnswered = false; S.ownField = false }
        if (turn !== 'kit') S.notifyAnswered = false
        if (turn !== 'kit' && turn !== 'notify') { S.appsAnswered = false; stop('apps') }
        if (turn !== 'kit' && turn !== 'apps' && turn !== 'notify') { S.goalAnswered = false; S.ownGoal = false; S.suggestion = null; S.kitGeneral = false }
        S.failed = []; S.added = false; S.off = new Set()
        render(true)
      }

      /* ── a way to a model ── */
      const askAuto = async (body) => {
        const r = await call('/kybernos/model/auto', 'POST', body)
        if (r !== null && r.ok === true && r.switched === true && typeof r.model === 'string') { S.picked = { provider: r.provider, model: r.model, scope: r.scope }; return 'done' }
        if (r !== null && r.ok === true && r.switched === false && (r.reason === 'provider-not-routable' || r.reason === 'no-model')) return 'wait'
        return 'stop'
      }
      // A route is hot-applied a few seconds after it is written: the screen does not wait for it, the choice follows.
      const autoSelect = async (provider, model) => {
        const body = { provider: provider }
        if (typeof model === 'string' && model !== '') body.model = model
        if (S.standalone && typeof env.sessionId === 'string' && env.sessionId !== '') { body.sessionId = env.sessionId; body.force = true }
        if (await askAuto(body) !== 'wait') return
        const retry = async () => { for (const ms of [1500, 3000, 4500]) { await wait(ms); if (await askAuto(body) !== 'wait') return } }
        retry()
      }
      const connected = (model, label) => {
        S.model = model
        S.conn = label
        S.view = null
        S.keyDraft = ''
        if (S.standalone && !S.kitOnly) {
          const picked = S.picked
          close()
          if (typeof env.onConnected === 'function') { try { env.onConnected(model, picked) } catch (e) { /* the card is gone */ } }
          return
        }
        const turn = current()
        // From the kit (« this chat can't answer yet »): stay there.
        if (turn === 'kit') { render(true); return }
        // Signed in to the account: its card says so, with the way to another provider, before the next question.
        if (model === 'cloud' && turn === 'signin') { S.signedCard = true; render(true); return }
        next()
      }
      // The phone app lists `signin` in `KybernosCaps` when it has its own sign-in screen to open (`kybernos://signin`).
      const shellSigns = () => {
        try {
          const ua = String(win.navigator.userAgent)
          const m = /(?:^|\s)KybernosCaps\/([a-z][a-z0-9,-]{0,63})(?=\s|$)/.exec(ua)
          return /\bKybernosHost\/\S+ \((ios|android)\)/.test(ua) && m !== null && m[1].split(',').indexOf('signin') >= 0
        } catch (e) { return false }
      }
      // The account: the pairing the Kybernos Cloud card uses. The person picks Google, Apple or e-mail on the page that opens.
      const cloudIn = async (state, models) => {
        const user = state !== undefined && state !== null && state.user !== undefined && state.user !== null ? state.user : null
        S.accountEmail = user !== null && typeof user.email === 'string' ? user.email : null
        S.accountModels = models !== undefined && models !== null && typeof models.count === 'number' ? models.count : null
        S.hasAccount = true
        await autoSelect('kybernos')
        if (root === null) return
        connected('cloud', S.accountEmail !== null ? S.accountEmail : T('acct'))
      }
      const poll = async () => {
        if (root === null || S.view !== 'wait') return
        const r = await call('/kybernos-cloud/poll', 'POST')
        if (root === null || S.view !== 'wait') return
        if (r !== null && r.ok === true && r.connected === true) { await cloudIn(r.state, r.models); return }
        if (r !== null && r.ok === true && (r.status === 'expired' || r.status === 'denied')) { S.error = r.status; show('err'); return }
        later('poll', poll, 2000)
      }
      // In the phone app, on the app's server (kybernos-cloud `onAppServer`): the app's own sign-in screen, no code to carry to a browser.
      const startCloud = async () => {
        if (shellSigns() === true) {
          const at = await call('/kybernos-cloud/server', 'GET')
          const onApp = at === null || at.ok !== true || at.source === 'env' || (at.server !== null && typeof at.server === 'object' && at.server.id === 'kybernos-cloud')
          if (onApp) { try { win.location.assign('kybernos://signin'); return } catch (e) { /* the code below */ } }
        }
        S.error = null; S.pairing = null
        show('wait')
        const r = await call('/kybernos-cloud/start', 'POST')
        if (root === null || S.view !== 'wait') return
        if (r !== null && r.ok === true && r.connected === true) { await cloudIn(r.state, r.models); return }
        const p = r !== null && r.ok === true ? r.pairing : null
        if (p === null || p === undefined || typeof p.user_code !== 'string') { S.error = 'net'; show('err'); return }
        S.pairing = { code: p.user_code, url: webUrl(p.activation_url) }
        if (S.pairing.url !== null) env.open(S.pairing.url)
        render(false)
        later('poll', poll, 2000)
      }
      // An abandoned pairing would sit on the host until it expires.
      const dropPairing = () => { if (S.view === 'wait' && S.model !== 'cloud') call('/kybernos-cloud/disconnect', 'POST', { confirm: true }) }
      const signIn = (provider) => {
        if (!S.hasCloud) { S.siNote = T('si.nocloud'); render(false); return }
        if (provider !== 'email' && S.social !== null && S.social[provider] !== true) { S.siNote = T('si.na', { name: provider === 'google' ? 'Google' : 'Apple' }); render(false); return }
        startCloud()
      }
      // A key pasted here and a model pulled here go through the page that owns the write (it publishes a function for this wizard).
      const modelsSeam = () => { try { const x = win.__KB_MODELS__; return x !== undefined && x !== null && typeof x.saveKey === 'function' ? x : null } catch (e) { return null } }
      const localSeam = () => { try { const x = win.__KB_LOCAL__; return x !== undefined && x !== null && typeof x.recommend === 'function' && typeof x.connect === 'function' ? x : null } catch (e) { return null } }
      const provName = (id) => { const p = KB_OB_PROVIDERS.find((x) => x.id === id); return p !== undefined && p.name !== null ? p.name : (id === S.provider && S.provName !== null ? S.provName : T('prov.other')) }
      const saveKey = async () => {
        const seam = modelsSeam()
        if (seam === null) { S.keyMsg = 'fail'; render(false); return }
        S.keyMsg = 'checking'; render(false)
        let r = null
        try { r = await seam.saveKey(S.provider, S.keyDraft) } catch (e) { r = null }
        if (root === null || S.view !== 'key') return
        if (r === null || r === undefined || r.ok !== true) { S.keyMsg = 'fail'; render(false); return }
        const provider = S.provider
        S.keyDraft = ''; S.keyMsg = null
        if (keyAside()) { if (S.keysAdded.indexOf(provName(provider)) < 0) S.keysAdded.push(provName(provider)); show(null); return }
        await autoSelect(provider)
        if (root === null) return
        connected('key', T('conn.key', { name: provName(provider) }))
      }
      const submitKey = async () => {
        const shape = kbObKeyShape(S.keyDraft)
        if (shape === null) { S.keyMsg = 'format'; render(false); return }
        S.keyDraft = shape; S.keyMsg = 'checking'; render(false)
        const chk = await call('/kybernos-models/key/check', 'POST', { provider: S.provider, key: shape })
        if (root === null || S.view !== 'key') return
        const verdict = chk !== null && chk.ok === true && typeof chk.result === 'string' ? chk.result : 'unchecked'
        if (verdict === 'invalid' || verdict === 'denied') { S.keyMsg = verdict; render(false); return }
        if (verdict === 'unreachable') { S.keyMsg = 'unreach'; render(false); return }
        await saveKey()
      }
      const openProviders = async () => {
        show('providers')
        const seam = modelsSeam()
        if (S.provList !== null || seam === null || typeof seam.catalogue !== 'function') return
        let r = null
        try { r = await seam.catalogue() } catch (e) { r = null }
        if (root === null || r === null || r === undefined || !Array.isArray(r.providers)) return
        S.provList = r
        if (S.view === 'providers') render(false)
      }
      const connectModel = async (seam, id) => {
        let r = null
        for (const ms of [0, 3000, 5000]) {
          if (ms > 0) await wait(ms)
          try { r = await seam.connect(id) } catch (e) { r = null }
          if (r !== null && r !== undefined && (r.ok === true || r.reason !== 'write_refused')) return r
        }
        return r
      }
      const connectLocal = async () => {
        const seam = localSeam()
        let r = null
        try { r = seam !== null ? await connectModel(seam, S.localId) : null } catch (e) { r = null }
        S.busy = false
        if (root === null) return
        if (r === null || r === undefined || r.ok !== true) { S.localError = 'connect'; show('local'); return }
        const id = S.localId
        await autoSelect('ollama-local', id)
        if (root === null) return
        connected('local', T('conn.local', { id: id }))
      }
      // The pull goes on in the host whether this page is open or not; only this page can connect the model when it is done.
      const watchInstall = (id) => {
        let tries = 0
        const tick = async () => {
          tries += 1
          const r = await call('/modeles-locaux/installation', 'GET')
          const job = r !== null && r.ok === true ? r.job : null
          if (job !== null && job !== undefined && job.running !== true) {
            const seam = localSeam()
            if (job.ok === true && job.cible === id && seam !== null) {
              try { const done = await connectModel(seam, id); if (done !== null && done !== undefined && done.ok === true) await askAuto({ provider: 'ollama-local', model: id }) } catch (e) { /* Settings connects it */ }
            }
            return
          }
          if (tries < 1200) win.setTimeout(tick, 2000)
        }
        win.setTimeout(tick, 2000)
      }
      const jobTick = async () => {
        if (root === null || S.view !== 'installing') return
        const r = await call('/modeles-locaux/installation', 'GET')
        if (root === null || S.view !== 'installing') return
        const job = r !== null && r.ok === true ? r.job : null
        if (job === null || job === undefined || job.running === true) { if (job !== null && job !== undefined) { S.job = job; render(false) } later('job', jobTick, 900); return }
        if (job.annule === true) { show('local'); return }
        if (job.ok === true) { await connectLocal(); return }
        S.localError = 'fail'; show('local')
      }
      const startInstall = async (reco) => {
        S.localId = reco.id; S.job = null; S.localError = null
        show('installing')
        const r = await call('/modeles-locaux/installer', 'POST', { cible: reco.id, installeMoteur: true })
        if (root === null || S.view !== 'installing') return
        if (r === null || r.ok !== true) {
          const code = r !== null && typeof r.error === 'string' ? r.error : ''
          S.localError = code === 'occupe' ? 'busy' : (code === 'brew-indisponible' || code === 'ollama-absent' ? 'noengine' : 'fail')
          show('local')
          return
        }
        later('job', jobTick, 900)
      }

      /* ── the field, the goal ── */
      const think = async (body) => {
        S.thinking = true; render(false)
        const r = await call('/kybernos/onboarding/suggest', 'POST', { ...body, lang: S.lang })
        S.thinking = false
        return r !== null && r.ok === true ? r : null
      }
      const pickField = (id, words) => {
        S.field = id; S.customField = words || ''; S.fieldAnswered = true; S.ownField = false; S.offer = null
        S.goals = []; S.customGoal = ''; S.goalAnswered = false; S.kitGeneral = false; S.off = new Set()
        const p = pack()
        if (p !== null) { S.mode = kbObModeOf(p); S.agents = kbObAgentsOf(p).preset }
        next()
      }
      // The person's own field: a model may suggest a pack (checked by the host); without one, the packs' keywords may only OFFER one.
      const ownField = async (words) => {
        S.customField = words
        let id = null
        if (canAnswer()) {
          const at = S.history.length
          const r = await think({ customField: words })
          if (root === null || S.history.length !== at || current() !== 'field') return
          if (r !== null) { id = r.field; S.suggestion = r }
        } else id = kbObDomainFromText(S.packs, words)
        if (id !== null && id !== 'general' && kbObPackOf(S.packs, id) !== null) { S.offer = id; S.ownField = false; render(true) } else pickField('general', words)
      }
      // « Something else », with a model: the person describes their work in a few sentences; Kaby says back what it understood and the
      // closest field, and the person confirms (owner, 2026-12-03). Without a summary it falls back to the offer of a field.
      const describe = async (words) => {
        S.customField = Array.from(words).slice(0, 60).join('')
        const at = S.history.length
        const r = await think({ about: words })
        if (root === null || S.history.length !== at || current() !== 'field') return
        if (r !== null && typeof r.summary === 'string' && r.summary !== '') { S.suggestion = r; S.understood = { field: r.field, summary: r.summary, label: typeof r.label === 'string' && r.label !== '' ? r.label : S.customField }; S.describe = false; render(true); return }
        if (r !== null) S.suggestion = r
        const id = r !== null ? r.field : null
        if (id !== null && id !== 'general' && kbObPackOf(S.packs, id) !== null) { S.offer = id; S.describe = false; render(true) } else pickField('general', S.customField)
      }
      const understoodYes = () => { const u = S.understood; S.understood = null; pickField(kbObPackOf(S.packs, u.field) !== null ? u.field : 'general', u.label) }
      const understoodNo = () => { S.understood = null; S.describe = true; render(true) }
      // A work address (the account's, or the one typed at the sign-in): Kaby reads what is public about it and fills the next steps in; the
      // person confirms, corrects or turns it down. A personal mailbox, or nothing found, asks the person instead.
      const lookAddress = () => (typeof S.accountEmail === 'string' && S.accountEmail.indexOf('@') > 0 ? S.accountEmail : (S.mailDraft.indexOf('@') > 0 ? S.mailDraft.trim() : ''))
      const lookUp = async () => {
        const email = lookAddress()
        S.lookDomain = email.split('@').pop().toLowerCase()
        const at = S.history.length
        const r = await call('/kybernos/onboarding/lookup', 'POST', { email: email, lang: S.lang })
        if (root === null || S.history.length !== at || current() !== 'field' || S.lookup !== 'wait') return
        if (r !== null && r.ok === true && typeof r.org === 'string' && r.org !== '') { S.lookup = r; render(true); return }
        S.lookup = 'done'
        const code = r !== null && typeof r.error === 'string' ? r.error : ''
        if (code === 'personal' || code === 'nothing-found') { S.describe = true; S.lookMiss = code === 'nothing-found' }
        render(true)
      }
      const lookSentence = (r) => [[r.name, r.role].filter((x) => typeof x === 'string' && x !== '').join(', '), r.org, r.what].filter((x) => typeof x === 'string' && x !== '').join(' · ')
      const lookYes = () => {
        const r = S.lookup
        S.lookup = 'done'
        // What the person confirmed is kept as « about you » (the same answer as « Tell Kaby about you »), nothing more.
        Promise.resolve(env.post({ action: 'about', about: { site: S.lookDomain, words: lookSentence(r) } })).catch(() => null)
        S.suggestion = { field: r.field, goals: Array.isArray(r.goals) ? r.goals : [], task: typeof r.task === 'string' ? r.task : null }
        const id = typeof r.field === 'string' && kbObPackOf(S.packs, r.field) !== null ? r.field : 'general'
        pickField(id, typeof r.label === 'string' && r.label !== '' ? r.label : r.org)
      }
      const lookFix = () => { const r = S.lookup; S.lookup = 'done'; S.aboutDraft = lookSentence(r); S.describe = true; render(true) }
      const lookNo = () => { S.lookup = 'done'; S.aboutDraft = ''; S.describe = true; render(true) }
      const pickGoal = (id) => {
        S.goals = S.goals.indexOf(id) >= 0 ? S.goals.filter((g) => g !== id) : S.goals.concat([id])
        S.customGoal = ''
        render(false)
      }
      const goalsDone = () => {
        if (S.goals.length === 0) return
        S.goalAnswered = true; S.ownGoal = false; S.kitGeneral = false; S.off = new Set()
        S.task = kbObStarterOf(S.lang, pack(), S.goals, '')
        next()
      }
      const ownGoal = async (words) => {
        S.customGoal = words; S.goals = []; S.kitGeneral = false; S.off = new Set()
        S.task = words
        if (canAnswer()) {
          const at = S.history.length
          const r = await think({ field: S.field, customField: S.customField, goal: words })
          if (root === null || S.history.length !== at || current() !== 'goal') return
          if (r === null) S.kitGeneral = true
          else { if (r.field === S.field) S.goals = r.goals; if (typeof r.task === 'string') S.task = r.task }
        }
        S.goalAnswered = true; S.ownGoal = false
        next()
      }

      /* ── the kit and the end ── */
      const kitLoad = async () => {
        if (S.installed !== null || S.loading === true) return
        S.loading = true
        let skills = []
        const sk = await call('/kybernos-skills/skills', 'GET')
        if (sk !== null && sk.ok === true && Array.isArray(sk.skills)) skills = sk.skills.map((x) => (x !== null && typeof x === 'object' ? x.name : null)).filter((n) => typeof n === 'string')
        const teams = []
        try {
          const r = await host.call('kybers/load', {})
          if (r !== null && r !== undefined && r.ok === true && Array.isArray(r.roots)) for (const rt of r.roots) for (const k of (Array.isArray(rt.kybers) ? rt.kybers : [])) if (k !== null && typeof k === 'object' && typeof k.id === 'string') teams.push(k.id)
        } catch (e) { /* no team host: nothing is marked installed */ }
        const tk = await call('/kybernos/tasks', 'POST', { action: 'list' })
        const autos = tk !== null && tk.ok === true && Array.isArray(tk.tasks) ? tk.tasks.map((x) => (x !== null && typeof x === 'object' ? x.name : null)).filter((n) => typeof n === 'string') : []
        S.loading = false
        S.installed = { skills: skills, teams: teams, autos: autos }
        // The kit made the message taller after it came into view: it is brought to the top again.
        if (root !== null && current() === 'kit') { render(false); toNewest() }
      }
      const installOne = async (row) => {
        if (row.kind === 'auto') {
          const r = await call('/kybernos/tasks', 'POST', { action: 'create', task: { name: P(row.item.name), prompt: P(row.item.prompt), schedule: { mode: 'cron', cron: row.item.cron }, active: false, approvals: 'ask' } })
          return r !== null && r.ok === true
        }
        if (row.kind === 'skill') {
          const r = row.item.source === 'kybernos' ? await call('/kybernos/domain/skill', 'POST', { name: row.item.name }) : await call('/kybernos-skills/install', 'POST', { source: row.item.source, name: row.item.name })
          return r !== null && (r.ok === true || r.error === 'already_installed')
        }
        const t = row.item
        try {
          const r = await host.call('kybers/create', { name: t.name, id: t.id, mission: t.mission, topology: t.topology, roles: t.roles, skills: t.skills, stages: t.stages, ui: { name: t.name, icon: t.icon, color: t.color, category: t.category, tags: t.tags }, home: true })
          return r !== null && r !== undefined && r.ok === true
        } catch (e) { return false }
      }
      const remember = (row) => {
        if (S.installed === null) return
        if (row.kind === 'skill') S.installed.skills.push(row.item.name)
        else if (row.kind === 'team') S.installed.teams.push(row.item.id)
        else S.installed.autos.push(P(row.item.name))
      }
      /**
       * Installs the rows that are on. What fails is named and can be tried again; `then` runs once nothing is left failing (or the person goes on).
       * `quiet` (the first run's kit, added without a word): no count on screen, and what fails is left out for the Skills page instead of stopping the run.
       */
      const install = async (list, then, quiet) => {
        const failed = []
        for (let i = 0; i < list.length; i += 1) {
          if (quiet !== true) { S.progress = { i: i + 1, n: list.length }; render(false) }
          if (await installOne(list[i])) remember(list[i]); else failed.push(list[i])
          if (root === null) return
        }
        S.progress = null
        if (quiet === true) { then(); return }
        S.failed = failed
        S.pending = then
        if (failed.length === 0) { then(); return }
        render(true)
        // What failed and its « Try again » are under the kit: they must be on screen.
        const again = root !== null ? root.querySelector('[data-ob-first="retry"]') : null
        if (again !== null && typeof again.scrollIntoView === 'function') again.scrollIntoView({ block: 'nearest' })
      }
      const withKit = (then) => {
        if (S.progress !== null || S.busy || finished) return
        if (S.installed === null) return
        install(kbObKitTodo(rows(), S.off), then)
      }
      /** The kit added without a word: what fails is left out (it can be added later from the Skills page), and the run goes on. */
      const quietKit = async (then) => {
        if (S.progress !== null || S.busy || finished || S.installed === null) return
        S.opening = true
        render(false)
        install(kbObQuietTodo(rows()), () => { S.opening = false; then() }, true)
      }
      const memoryWrite = async () => {
        if (!(S.model === 'cloud' || S.ready === 'cloud')) return
        const text = kbObMemoryText(S.lang, fieldName(), kbObGoalsOf(pack(), S.goals).map((g) => P(g.name)).concat(S.customGoal !== '' ? [S.customGoal] : []), S.mode, { agents: S.agents, audience: S.audience })
        if (text === null) return
        let r = null
        if (S.memoryId !== null) r = await call('/kybernos-cloud/memory/update', 'POST', { id: S.memoryId, content: text })
        if (r === null || r.ok !== true) r = await call('/kybernos-cloud/memory/add', 'POST', { kind: 'fact', source: 'taught', pinned: true, content: text })
        const m = r !== null && r.ok === true && r.memory !== null && typeof r.memory === 'object' ? r.memory : null
        if (m !== null && (typeof m.id === 'string' || Number.isInteger(m.id))) S.memoryId = String(m.id)
      }
      /** A new person starts on one low-cost general model of what is connected (changeable at any time); nobody else's choice moves. */
      const starterModel = async () => {
        if (!S.firstRun) return
        const way = S.model !== null ? S.model : S.ready
        if (way === 'cloud') {
          const st = await call('/kybernos-cloud/status', 'GET')
          const m = st !== null && st.ok === true && st.state !== undefined && st.state !== null ? st.state.models : null
          const cheapest = m !== null && m !== undefined && typeof m.cheapest === 'string' ? m.cheapest : undefined
          await askAuto({ provider: 'kybernos', starter: true, ...(cheapest !== undefined ? { model: cheapest } : {}) })
        } else if (way === 'key') await askAuto({ provider: S.provider, starter: true })
      }
      const completeBody = () => {
        const saved = S.saved
        const field = S.fieldAnswered ? S.field : (typeof saved.domain === 'string' ? saved.domain : null)
        return {
          action: 'complete', profil: field,
          goals: S.fieldAnswered ? S.goals : (Array.isArray(saved.goals) ? saved.goals : []),
          customGoals: S.fieldAnswered ? (S.customGoal !== '' ? [S.customGoal] : []) : (Array.isArray(saved.customGoals) ? saved.customGoals : []),
          customField: S.fieldAnswered ? (S.customField !== '' ? S.customField : null) : (typeof saved.customField === 'string' ? saved.customField : null),
          uiMode: S.mode, audience: S.audience, model: S.model !== null ? S.model : (S.ready !== null ? S.ready : 'later'), lang: S.lang, memoryId: S.memoryId, theme: S.theme, agents: S.agents,
        }
      }
      const reloadDomain = (posted) => {
        if (posted === null || posted === undefined || typeof posted.then !== 'function') return Promise.resolve()
        return posted.then(() => { try { win.dispatchEvent(new win.CustomEvent('kb-domain-reload')) } catch (e) { /* no events */ } }).catch(() => null)
      }
      /** The first run ends: the field's look, the memory line, the starting model, the saved answers, then the chat (`task` sent on the person's tap; `draft` only typed). */
      const finalize = async (task, draft) => {
        if (finished) return
        finished = true
        S.opening = true
        render(false)
        dropPairing()
        if (S.fieldAnswered) {
          // The answer to the first question is a theme: taken whole where that keeps this page, else the field's colours and shapes alone. Before the
          // answers are saved: a trade theme notes what Kaby followed until now, and leaving it gives that back.
          const themeId = kbObThemeOf(pack())
          const whole = await kbObThemeTaken(win, S.field)
          S.theme = themeId !== null && (whole || (await kbObThemeApplied(win, themeId))) ? themeId : null
          await memoryWrite()
        }
        await starterModel()
        await reloadDomain(env.post(completeBody()))
        const account = S.model === 'cloud' || S.ready === 'cloud'
        const autoRow = S.installed !== null ? rows().find((r) => r.kind === 'auto' && r.done !== true) : undefined
        const after = { lang: S.lang, field: S.field, account: account, auto: autoRow !== undefined ? kbObAutoOffer(autoRow.item, S.lang) : null }
        const picked = S.picked
        close()
        if (typeof task === 'string' && task !== '' && typeof win.__KB_SEND__ === 'function') {
          win.__KB_SEND__(task, (sid) => {
            if (typeof sid !== 'string' || sid === '') return
            kbObAfterWrite(win.localStorage, { sid: sid, step: after.auto !== null ? 'auto' : 'about', ...after })
            try { win.dispatchEvent(new win.CustomEvent('kb-ob-after')) } catch (e) { /* no events */ }
          }, picked)
        } else if (typeof draft === 'string' && typeof win.__KB_ASK__ === 'function') win.__KB_ASK__(draft)
      }
      const addKitOnly = () => withKit(async () => {
        if (!S.kitAlone) {
          const themeId = kbObThemeOf(pack())
          if (themeId !== null) await kbObThemeApplied(win, themeId)
          if (S.field !== null) await reloadDomain(env.post({ action: 'domain', profil: S.field, goals: S.goals }))
        }
        if (root === null) return
        S.added = true
        render(true)
      })
      const toSettings = (names) => { if (!S.standalone) { finished = true; env.post({ ...completeBody(), model: 'later' }) } close(); env.openSettings(names) }

      /* ── the views of « a way to a model » (under the sign-in, or the kit) ── */
      // The computer's own sign-in (screen s1 of the approved journey): the address is typed here, the code on the page the Kybernos Cloud
      // bundle opens above (`window.__KB_SIGNIN__`). The phone app keeps its own door, and a host or server without e-mail codes the browser.
      const inShell = () => { try { return /\bKybernosHost\/\S+ \((ios|android)\)/.test(String(win.navigator.userAgent)) } catch (e) { return false } }
      const byMail = () => S.hasCloud === true && S.emailCode === true && S.appAccount !== true && !inShell()
      const signInSeam = () => { try { const x = win.__KB_SIGNIN__; return x !== undefined && x !== null && x.v === 1 && typeof x.open === 'function' ? x : null } catch (e) { return null } }
      /** The documents the server publishes that this screen can link to: only web addresses. */
      const documents = () => ['terms', 'privacy'].filter((id) => S.legal !== null && typeof S.legal === 'object' && S.legal[id] !== null && typeof S.legal[id] === 'object' && webUrl(S.legal[id].url) !== null)
      const openMail = () => {
        const email = S.mailDraft.trim()
        if (email === '') return
        const seam = signInSeam()
        if (seam === null) { startCloud(); return } // an older Kybernos Cloud bundle: the code in the browser, as before
        const back = (then) => (value) => { S.signing = false; if (root !== null) then(value) }
        S.signing = true
        try {
          // The yes to the documents is the one of the person who had the sentence under their eyes.
          seam.open({ email: email, accepted: documents().length > 0, onDone: back((r) => cloudIn(r.state, r.models)), onClose: back(() => render(true)), onBrowser: back(() => startCloud()) })
        } catch (e) { S.signing = false; startCloud() }
      }
      const termsLine = () => {
        const have = documents()
        if (have.length === 0) return null
        const p = h('p', 'kb-ob-terms')
        for (const part of T('si.accept.' + (have.length === 2 ? 'both' : have[0])).split(/(\{terms\}|\{privacy\})/)) {
          const id = part === '{terms}' ? 'terms' : (part === '{privacy}' ? 'privacy' : null)
          if (id === null) { if (part !== '') p.appendChild(doc.createTextNode(part)); continue }
          const a = ext(T('si.' + id), S.legal[id].url)
          a.className = 'kb-ob-doc'
          add(p, a)
        }
        return p
      }
      const mailView = () => {
        const box = h('div', 'kb-ob-stack')
        // Drawn and greyed until their sign-in is plugged in.
        const soon = (key, ico) => {
          const b = second(T(key), () => {}, ico)
          b.disabled = true
          b.setAttribute('data-ob-soon', ico)
          return add(b, h('small', 'kb-ob-soon', T('si.soon')))
        }
        add(box, soon('si.google', 'google'), soon('si.apple', 'apple'), h('div', 'kb-ob-or', T('si.or')))
        const f = h('form', 'kb-ob-mail')
        f.noValidate = true
        const input = h('input', 'kb-ob-input')
        input.type = 'email'
        input.value = S.mailDraft
        input.placeholder = T('si.mail')
        input.setAttribute('aria-label', T('si.mail'))
        input.setAttribute('autocomplete', 'email')
        input.setAttribute('data-ob-first', 'mail')
        input.setAttribute('data-ob-keep', 'mail')
        input.addEventListener('input', () => { S.mailDraft = input.value })
        const go = h('button', 'kb-ob-btn kb-ob-cta')
        go.type = 'submit'
        go.appendChild(h('span', '', T('si.go')))
        f.addEventListener('submit', (ev) => { ev.preventDefault(); if (S.mailDraft.trim() === '') { input.focus(); return } openMail() })
        add(box, add(f, input, go), note(T('si.code'), 'fine'), termsLine())
        return add(box, link(T('si.key'), () => show('other')))
      }
      const signinView = () => {
        // the app holds the person's account already: one button, not three doors that all open the same page
        if (S.appAccount && S.hasCloud) {
          const a = primary(T('si.approve'), () => signIn('email'), 'account')
          a.setAttribute('data-ob-first', 'approve')
          return add(h('div', 'kb-ob-stack'), a, note(T('si.step')), link(T('si.other'), () => show('other')))
        }
        if (byMail()) return mailView()
        const box = h('div', 'kb-ob-stack')
        const g = primary(T('si.google'), () => signIn('google'), 'google')
        g.setAttribute('data-ob-first', 'google')
        add(box, g, second(T('si.apple'), () => signIn('apple'), 'apple'), second(T('si.email'), () => signIn('email'), 'mail'))
        if (S.siNote !== null) add(box, note(S.siNote, 'bad'))
        // not in the phone app that has its own sign-in screen: nothing is finished in a browser there
        else if (shellSigns() !== true) add(box, note(T('si.browser')))
        return add(box, link(T('si.other'), () => show('other')))
      }
      const option = (ico, title, sub, onClick) => {
        const b = button('kb-ob-row', title, onClick)
        const text = b.querySelector('span')
        text.className = 'kb-ob-row-text'
        text.textContent = ''
        add(text, h('b', '', title), h('small', '', sub))
        b.insertBefore(add(h('span', 'kb-ob-glyph'), icon(ico)), text)
        b.appendChild(icon('chevron', 'kb-ob-flip'))
        return b
      }
      const modelView = () => {
        const box = h('div', 'kb-ob-stack')
        if (S.view === 'wait') {
          add(box, h('p', 'kb-ob-lead', T('wait.t')), note(T('wait.s')))
          add(box, add(h('div', 'kb-ob-code'), h('small', '', T('wait.code')), h('b', '', S.pairing !== null ? S.pairing.code : '…')))
          if (S.pairing !== null) {
            add(box, add(h('div', 'kb-ob-pair'),
              second(S.copied ? T('wait.copied') : T('wait.copy'), () => {
                try { const p = win.navigator.clipboard.writeText(S.pairing.code); if (p && p.catch) p.catch(() => {}) } catch (e) { return }
                S.copied = true; render(false); later('copy', () => { S.copied = false; render(false) }, 1500)
              }),
              second(T('wait.reopen'), () => { if (S.pairing !== null && S.pairing.url !== null) env.open(S.pairing.url) })))
          }
          return add(box, waiting(T('wait.state')), link(T('cancel'), () => { stop('poll'); call('/kybernos-cloud/disconnect', 'POST', { confirm: true }); show(null) }))
        }
        if (S.view === 'err') {
          return add(box, h('p', 'kb-ob-lead', T('err.t')), note(T(S.error === 'expired' || S.error === 'denied' ? 'err.' + S.error : 'err.net'), 'bad'), primary(T('retry'), startCloud), link(T('si.other'), () => show('other')))
        }
        if (S.view === 'signin') return signinView()
        if (S.view === 'other') {
          add(box, h('p', 'kb-ob-lead', T('other.t')))
          const first = option('key', T('other.key'), T('other.key.d'), () => show('key'))
          first.setAttribute('data-ob-first', 'key')
          add(box, first)
          if (S.hasLocal) add(box, option('cpu', T('other.local'), T('other.local.d'), () => show('local')))
          if (current() === 'signin') add(box, link(T('other.account'), () => show(null)))
          if (current() === 'signin' && !S.standalone) add(box, link(T('other.later'), () => { S.model = S.ready === null ? 'later' : null; S.conn = T('conn.later'); next() }))
          if (current() !== 'signin') add(box, link(T('cancel'), () => show(null)))
          return box
        }
        if (S.view === 'key') {
          add(box, h('h1', 'kb-ob-title', T('key.t')), note(T('key.what')))
          const chips = h('div', 'kb-ob-chips')
          chips.setAttribute('role', 'group')
          // The three best known, and the one chosen or recognised from the key; every other one is behind « Other ».
          const listed = KB_OB_PROVIDERS.filter((p) => KB_OB_KEY_CHIPS.indexOf(p.id) >= 0 || (p.id === S.provider && p.id !== 'other'))
          if (!listed.some((p) => p.id === S.provider)) listed.push({ id: S.provider, name: provName(S.provider) })
          for (const p of listed) {
            const c = button('kb-ob-chip', p.short || p.name, () => { S.provider = p.id; S.keyMsg = null; render(false) })
            c.setAttribute('aria-pressed', S.provider === p.id ? 'true' : 'false')
            add(chips, c)
          }
          add(chips, button('kb-ob-chip kb-ob-chip-own', T('key.more'), openProviders))
          add(box, chips)
          const known = KB_OB_PROVIDERS.find((p) => p.id === S.provider)
          const where = known !== undefined && known.host !== null ? 'https://' + known.host + known.path : webUrl(S.provDoc)
          const ways = add(h('div', 'kb-ob-links'), where !== null ? ext(T('key.where'), where) : null,
            keyAside() ? link(T('cancel'), () => show(null)) : (current() === 'signin' && S.hasCloud ? link(T('key.signin'), () => show(null)) : link(T('si.other'), () => show('other'))))
          if (modelsSeam() === null) return add(box, primary(T('key.settings'), () => toSettings(['kybernos-models', 'models'])), ways)
          const f = h('form', 'kb-ob-inline')
          const input = h('input', 'kb-ob-input')
          input.type = 'password'
          input.value = S.keyDraft
          input.placeholder = T('key.ph')
          input.setAttribute('aria-label', T('key.t'))
          input.setAttribute('autocomplete', 'off')
          input.setAttribute('spellcheck', 'false')
          input.setAttribute('data-ob-first', 'key')
          input.disabled = S.keyMsg === 'checking'
          const save = h('button', 'kb-ob-btn kb-ob-cta')
          save.type = 'submit'
          save.appendChild(h('span', '', T(S.keyMsg === 'unreach' ? 'retry' : 'key.save')))
          save.disabled = S.keyMsg === 'checking' || kbObKeyShape(S.keyDraft) === null
          input.addEventListener('input', () => {
            S.keyDraft = input.value
            const named = kbObProviderFromKey(S.keyDraft)
            if (named !== null && named !== S.provider) { S.provider = named; S.keyMsg = null; render(true); return }
            save.disabled = kbObKeyShape(S.keyDraft) === null
          })
          f.addEventListener('submit', (ev) => { ev.preventDefault(); if (!save.disabled) submitKey() })
          add(box, add(f, input, note(T('key.pay'), 'fine'), save))
          if (S.keyMsg === 'checking') add(box, waiting(T('key.checking')))
          else if (S.keyMsg !== null) add(box, note(T('key.err.' + S.keyMsg, { name: provName(S.provider) }), 'bad'))
          if (S.keyMsg === 'unreach') add(box, second(T('key.anyway'), saveKey))
          return add(box, note(T(S.phone ? 'key.s.phone' : 'key.s'), 'fine'), ways)
        }
        if (S.view === 'providers') {
          add(box, h('p', 'kb-ob-lead', T('prov.more')))
          const input = h('input', 'kb-ob-input')
          input.type = 'search'
          input.value = S.provQuery
          input.placeholder = T('prov.search')
          input.setAttribute('aria-label', T('prov.search'))
          input.setAttribute('data-ob-first', 'search')
          const list = h('div', 'kb-ob-list')
          // Only the list is rebuilt while typing, so the field keeps its focus (and the phone its keyboard).
          const fill = () => {
            list.textContent = ''
            const all = S.provList !== null ? S.provList.providers : []
            const secs = kbObSections(all, S.provList !== null ? S.provList.popular : [], S.provQuery)
            const flat = secs.reduce((a, sec) => a.concat(sec.items), [])
            if (flat.length === 0) { add(list, note(modelsSeam() === null ? T('key.settings') : T('prov.none'))); return }
            for (const p of flat) add(list, button('kb-ob-row kb-ob-row-slim', p.nom, () => { S.provider = p.id; S.provName = p.nom; S.provDoc = typeof p.doc === 'string' ? p.doc : null; S.keyMsg = null; show('key') }))
          }
          input.addEventListener('input', () => { S.provQuery = input.value; fill() })
          fill()
          return add(box, input, list, link(T('key.settings'), () => toSettings(['kybernos-models', 'models'])), keyAside() ? link(T('cancel'), () => show('key')) : link(T('si.other'), () => show('other')))
        }
        if (S.view === 'local') {
          add(box, h('p', 'kb-ob-lead', T('loc.t')), note(T('loc.s')))
          const m = S.machine
          const seam = localSeam()
          const reco = seam !== null && m !== null ? seam.recommend(typeof m.ramGo === 'number' ? m.ramGo : null) : null
          const gb = reco !== null && typeof reco.tailleGo === 'number' ? String(reco.tailleGo) : '?'
          const have = reco !== null && kbObHasModel(m, reco.id)
          // Ollama is set up through Homebrew, which the host only drives on a Mac.
          const noEngine = m !== null && m.ollama !== undefined && m.ollama !== null && m.ollama.present !== true && m.platform !== 'darwin'
          if (S.localError !== null) add(box, note(T('loc.' + (S.localError === 'noengine' ? 'noengine' : S.localError)), 'bad'))
          if (reco !== null) add(box, note(T('loc.reco', { id: reco.id, gb: gb })))
          if (noEngine) add(box, note(T('loc.noengine')))
          if (have) add(box, primary(T('loc.use', { id: reco.id }), () => { if (S.busy) return; S.busy = true; S.localId = reco.id; S.localError = null; render(false); connectLocal() }, 'cpu'))
          else if (reco !== null && !noEngine) add(box, primary(T('loc.install', { id: reco.id }), () => startInstall(reco), 'cpu'))
          return add(box, second(T('loc.settings'), () => { try { win.sessionStorage.setItem('kybernos.models.tab', 'local') } catch (e) { /* no storage: the page opens on its first tab */ } toSettings(['kybernos-models', 'models']) }), link(T('si.other'), () => show('other')))
        }
        if (S.view === 'installing') {
          add(box, h('p', 'kb-ob-lead', T('loc.ins', { id: S.localId })))
          const bar = h('progress', 'kb-ob-progress')
          bar.max = 100
          if (S.job !== null && typeof S.job.pct === 'number') bar.value = Math.max(2, Math.min(100, S.job.pct))
          bar.setAttribute('aria-label', T('loc.ins', { id: S.localId }))
          return add(box, bar, primary(T('loc.wait'), () => { stop('job'); const id = S.localId; watchInstall(id); connected('local', T('conn.local', { id: id })) }),
            link(T('cancel'), () => { stop('job'); call('/modeles-locaux/annuler', 'POST', {}); show('local') }))
        }
        return box
      }

      /* ── the choices of each question ── */
      /** One field of work as a photograph card. The field's drawing sits under the picture and shows when there is none to load. */
      const fieldCard = (p) => {
        const card = h('button', 'kb-ob-field')
        card.type = 'button'
        card.setAttribute('data-pack', p.id)
        const shot = h('span', 'kb-ob-shot')
        const picture = h('img', '')
        picture.alt = ''
        picture.setAttribute('decoding', 'async')
        picture.addEventListener('error', () => { try { picture.remove() } catch (e) { /* gone */ } })
        picture.src = kbObCover(p.id)
        add(shot, icon(p.icon), picture)
        add(card, shot, add(h('span', 'kb-ob-field-text'), h('b', '', P(p.name)), h('small', '', p.id === 'general' ? T('field.base') : P(p.tagline))))
        card.addEventListener('click', (ev) => { ev.preventDefault(); pickField(p.id, '') })
        return card
      }
      const fieldChoices = () => {
        const box = h('div', 'kb-ob-stack')
        if (S.thinking === true) return add(box, waiting(T('think')))
        if (S.lookup === null && S.fieldAnswered !== true && canAnswer() && lookAddress() !== '') { S.lookup = 'wait'; Promise.resolve().then(lookUp) }
        if (S.lookup === 'wait') return add(box, waiting(T('look.wait', { domain: S.lookDomain || lookAddress().split('@').pop() })))
        if (S.lookup !== null && typeof S.lookup === 'object') {
          const r = S.lookup
          const card = h('section', 'kb-ob-found')
          const row = (k, v) => (typeof v === 'string' && v !== '' ? add(h('div', 'kb-ob-found-row'), h('span', '', T(k)), h('b', '', v)) : null)
          add(card, row('look.name', r.name), row('look.role', r.role), row('look.org', [r.org, r.what].filter((x) => typeof x === 'string' && x !== '').join(', ')), row('look.field', r.label))
          const hosts = (Array.isArray(r.sources) ? r.sources : []).map((u) => { try { return new URL(u).hostname } catch (e) { return '' } }).filter((x, i, a) => x !== '' && a.indexOf(x) === i)
          if (hosts.length > 0) add(card, note(T('look.src', { list: hosts.join(', ') })))
          const yes = primary(T('look.ok'), lookYes)
          yes.setAttribute('data-ob-first', 'lookup-ok')
          const fix = second(T('look.fix'), lookFix)
          fix.setAttribute('data-ob-first', 'lookup-fix')
          const no = button('kb-ob-link', T('look.no'), lookNo)
          no.setAttribute('data-ob-first', 'lookup-no')
          return add(box, card, add(h('div', 'kb-ob-chips'), yes, fix, no))
        }
        if (S.understood !== null) {
          add(box, h('p', 'kb-ob-lead', S.understood.summary))
          const yes = primary(T('desc.yes'), understoodYes)
          yes.setAttribute('data-ob-first', 'about-yes')
          const no = second(T('desc.no'), understoodNo)
          no.setAttribute('data-ob-first', 'about-no')
          return add(box, add(h('div', 'kb-ob-chips'), yes, no))
        }
        // A field the model offered (it said no summary) comes before the description, which is otherwise always there with a model.
        if (S.offer !== null && S.offer !== undefined) {
          const p = kbObPackOf(S.packs, S.offer)
          add(box, h('p', 'kb-ob-lead', T('offer.t', { name: P(p.name) })))
          const use = primary(T('offer.use', { name: P(p.name) }), () => pickField(p.id, S.customField))
          use.setAttribute('data-pack', p.id)
          use.setAttribute('data-ob-first', 'offer')
          return add(box, use, second(T('offer.keep'), () => pickField('general', S.customField)))
        }
        if (describing()) {
          const toList = button('kb-ob-link', T('desc.list'), () => { S.describe = false; S.listMode = true; S.lookMiss = false; render(true) })
          toList.setAttribute('data-ob-list', '')
          return add(box, composer('aboutDraft', T('desc.ask'), T('desc.ph'), T('send'), describe, 600, { ready: () => S.thinking !== true, id: 'about-send', beside: toList }))
        }
        const grid = h('div', 'kb-ob-fields')
        for (const p of S.packs) add(grid, fieldCard(p))
        add(box, grid)
        // one « Skip » a screen: the header's (below), the same place on every question
        // « Write my answer »: with a model, a description Kaby says back (above); without one, a few words the packs' keywords may match.
        add(box, add(h('div', 'kb-ob-chips'), own(T('field.own'), () => { if (canAnswer()) S.describe = true; else S.ownField = !S.ownField; render(true) })))
        if (S.ownField) add(box, inline('fieldDraft', T('field.own'), T('field.own.ph'), T('cont'), ownField, 60))
        return box
      }
      const goalChoices = () => {
        const box = h('div', 'kb-ob-stack')
        if (S.thinking === true) return add(box, waiting(T('think')))
        // « Who is it for? » first, a tap (owner, 2026-12-03); the goals come under its answer. A kit asked from the Theme page skips it.
        if (!S.kitOnly) {
          if (S.audience === null) {
            const who = h('div', 'kb-ob-chips kb-ob-who-for')
            who.setAttribute('role', 'group')
            who.setAttribute('aria-label', T('who.t'))
            for (const k of ['me', 'team']) {
              const c = button('kb-ob-chip', T('who.' + k), () => { S.audience = k; render(true) })
              c.setAttribute('data-ob-who', k)
              if (k === 'me') c.setAttribute('data-ob-first', 'who')
              add(who, c)
            }
            return add(box, who)
          }
          const said = button('kb-ob-reply', T('who.' + S.audience), () => { S.audience = null; S.goals = []; render(true) })
          said.setAttribute('title', T('edit'))
          add(box, add(h('div', 'kb-ob-mine kb-ob-out'), said))
          add(box, sayRow((S.audience === 'team' ? [[null, T('who.team.s')]] : []).concat([[T('goal.t'), T('goal.many')]])))
        }
        const chips = h('div', 'kb-ob-chips')
        const p = pack() || kbObPackOf(S.packs, 'general')
        const suggested = S.suggestion !== null && S.suggestion.field === (p !== null ? p.id : null) ? S.suggestion.goals : []
        const goals = p !== null ? p.goals.slice().sort((a, b) => (suggested.indexOf(b.id) >= 0 ? 1 : 0) - (suggested.indexOf(a.id) >= 0 ? 1 : 0)) : []
        for (const g of goals) {
          const on = S.goals.indexOf(g.id) >= 0
          const c = button('kb-ob-chip kb-ob-goal', P(g.title), () => pickGoal(g.id))
          c.setAttribute('aria-pressed', on ? 'true' : 'false')
          c.setAttribute('data-ob-keep', 'goal-' + g.id)
          c.insertBefore(h('span', 'kb-ob-ck', on ? '\u2713' : ''), c.firstChild)
          if (suggested.indexOf(g.id) >= 0) { c.classList.add('kb-ob-suggested'); c.appendChild(h('small', '', T('goal.suggested'))) }
          add(chips, c)
        }
        const mine = own(T('goal.own'), () => { S.ownGoal = !S.ownGoal; render(true) })
        mine.setAttribute('aria-pressed', S.ownGoal ? 'true' : 'false')
        add(chips, mine)
        add(box, chips)
        if (S.ownGoal) add(box, inline('goalDraft', T('goal.own'), T('goal.own.ph'), T('cont'), ownGoal, 60))
        // On its own (the Theme page's kit) there is no foot: « Continue » sits under the goals.
        if (S.standalone) { const go = footBtn(true, T('cont'), goalsDone, 'goal-next'); go.disabled = S.goals.length === 0; add(box, go) }
        return box
      }
      const kitCard = () => {
        const p = kitPack()
        const card = h('section', 'kb-ob-kit')
        const title = S.kitGeneral || pack() === null || pack().id === 'general' ? T('kit.title0') : T('kit.title', { name: fieldName() })
        card.setAttribute('aria-label', title)
        add(card, h('h3', '', title))
        const list = rows()
        if (S.installed === null) return add(card, waiting(T('kit.load')))
        if (list.length === 0) add(card, note(T('kit.empty')))
        add(card, add(h('div', 'kb-ob-pills'), ...list.map((r) => h('span', 'kb-ob-pill' + (S.off.has(r.key) && !r.done ? ' kb-ob-off' : ''), rowName(r)))))
        const toggle = button('kb-ob-link', T(S.kitOpen ? 'kit.hide' : 'kit.see'), () => { S.kitOpen = !S.kitOpen; render(false) })
        toggle.setAttribute('aria-expanded', S.kitOpen ? 'true' : 'false')
        toggle.setAttribute('data-ob-keep', 'see')
        add(card, toggle)
        if (!S.kitOpen) return card
        const drawer = h('div', 'kb-ob-drawer')
        for (const r of list) {
          const on = r.done || !S.off.has(r.key)
          const sub = r.done ? T('kit.have') : (r.kind === 'skill' ? (assistantNow() ? T('kit.skill0') : T('kit.skill', { src: r.item.source === 'kybernos' ? 'Kybernos' : r.item.source })) : (r.kind === 'team' ? T('kit.team') : T('kit.auto', { when: kbObCronLabel(S.lang, r.item.cron) })))
          const sw = h('button', 'kb-ob-switch')
          sw.type = 'button'
          sw.setAttribute('role', 'switch')
          sw.setAttribute('aria-checked', on ? 'true' : 'false')
          sw.setAttribute('aria-label', rowName(r))
          sw.setAttribute('data-ob-keep', r.key)
          sw.disabled = r.done || S.progress !== null
          sw.appendChild(h('i'))
          sw.addEventListener('click', () => { if (S.off.has(r.key)) S.off.delete(r.key); else S.off.add(r.key); render(false) })
          const what = r.kind === 'skill' && r.item.d !== undefined && typeof r.item.d[S.lang] === 'string' ? r.item.d[S.lang] : ''
          add(drawer, add(h('div', 'kb-ob-item'), add(h('div', ''), h('b', '', rowName(r)), what !== '' ? h('small', '', what) : null, h('small', 'kb-ob-src', sub)), sw))
        }
        const apps = p !== null ? kbObFieldConnectors(p, kitGoals(), S.lang, 6).filter((x) => x.ticked).map((x) => x.app) : []
        if (apps.length > 0) add(drawer, add(h('div', 'kb-ob-extra'), h('b', '', T('kit.apps')), add(h('div', 'kb-ob-pills'), ...apps.map((a) => h('span', 'kb-ob-pill kb-ob-off', typeof kbAppName === 'function' ? kbAppName(a) : a)))))
        const guid = typeof S.guidance === 'string' ? S.guidance : (p !== null && p.ai !== null && p.ai !== undefined ? p.ai.guidance : null)
        if (typeof guid === 'string' && guid !== '') {
          const text = h('p', 'kb-ob-guid', guid)
          text.setAttribute('lang', 'en')
          text.setAttribute('dir', 'ltr')
          add(drawer, add(h('div', 'kb-ob-extra'), h('b', '', T('kit.guid')), text, h('small', '', T('kit.guid.note'))))
        }
        return add(card, drawer)
      }
      const kitChoices = () => {
        const box = h('div', 'kb-ob-stack')
        if (S.thinking === true) return add(box, waiting(T('think')))
        if (S.kitOnly) add(box, kitCard())
        if (S.opening === true) return add(box, waiting(T('opening')))
        if (S.progress !== null) { const w = waiting(T('kit.adding', { i: S.progress.i, n: S.progress.n })); return add(box, w) }
        if (S.failed.length > 0) {
          const retry = primary(T('retry'), () => { const list = S.failed; S.failed = []; install(list, S.pending) })
          retry.setAttribute('data-ob-first', 'retry')
          return add(box, add(h('div', 'kb-ob-failed'), note(T('kit.failed'), 'bad'), add(h('ul', ''), ...S.failed.map((r) => h('li', '', rowName(r))))), retry,
            second(T('kit.anyway'), () => { const then = S.pending; S.failed = []; then() }))
        }
        const loading = S.installed === null
        if (S.kitOnly) {
          if (S.added) return add(box, note(T('kit.added'), 'good'), primary(T('close'), close))
          const go = primary(T('kit.add'), addKitOnly)
          go.setAttribute('data-ob-first', 'add')
          go.disabled = loading
          return add(box, go)
        }
        if (!canAnswer()) {
          if (S.view !== null) return add(box, modelView())
          add(box, h('p', 'kb-ob-lead', T('nomodel.t')))
          if (S.hasCloud) add(box, primary(T('nomodel.signin'), () => show('signin'), 'account'))
          const cont = second(T('cont'), () => quietKit(() => finalize(null, '')))
          cont.disabled = loading
          return add(box, add(h('div', 'kb-ob-pair'), link(T('nomodel.other'), () => show('other')), cont))
        }
        // The first request is the person's own words; the ideas only fill the field. The field's skills and team are added at the send, without a word.
        // The ideas sit between the field and « Send », as in the mockup; going on without a request is the foot's « Not now ».
        const ideas = kbObTaskIdeas(S.lang, kitPack(), kitGoals(), S.task, 3)
        let chips = null
        if (ideas.length > 0) {
          chips = h('div', 'kb-ob-chips kb-ob-ideas')
          chips.setAttribute('aria-label', T('task.ideas'))
          for (const idea of ideas) {
            const c = button('kb-ob-chip', idea, () => {
              S.taskDraft = idea
              render(false)
              const field = root !== null ? root.querySelector('[data-ob-first="taskDraft"]') : null
              if (field !== null) { try { field.focus(); field.setSelectionRange(idea.length, idea.length) } catch (e) { /* not focusable */ } }
            })
            c.setAttribute('data-ob-idea', '')
            add(chips, c)
          }
        }
        return add(box, composer('taskDraft', T('kit.other'), T('task.ph'), T('send'), (v) => quietKit(() => finalize(v, null)), 2000, { middle: chips }))
      }

      /* ── the tools: apps to connect, another provider, notifications ── */
      // Mail and calendar first; only apps the server's catalogue lists and that need no key typed here.
      const KB_OB_APPS = ['gmail', 'outlook', 'googlecalendar', 'calendly']
      const notifyAsk = () => { try { return typeof win.Notification === 'function' && win.Notification.permission === 'default' } catch (e) { return false } }
      const appOf = (slug) => { const a = S.apps.cat.get(slug); return { slug: slug, name: typeof a.name === 'string' ? a.name : slug, logo: a.logo === true } }
      /** The field's own apps (its goals' connectors, the ticked goals first), those the server's catalogue lists, mail and calendar left out. */
      const fieldApps = () => {
        const p = pack()
        if (p === null || S.apps === null || S.apps === false) return []
        return kbObFieldConnectors(p, S.goals, S.lang, 12).map((x) => x.app).filter((slug, i, all) => KB_OB_APPS.indexOf(slug) < 0 && S.apps.cat.has(slug) && all.indexOf(slug) === i).slice(0, 6).map(appOf)
      }
      const baseApps = () => (S.apps !== null && S.apps !== false ? KB_OB_APPS.filter((slug) => S.apps.cat.has(slug)).map(appOf) : [])
      const appsList = () => baseApps().concat(fieldApps())
      /** The step is asked only when the server offers an app to connect; notifications are a step of their own. */
      const appsWorth = () => !S.kitOnly && !S.standalone && appsList().length > 0
      const notifyWorth = () => !S.kitOnly && !S.standalone && (notifyAsk() || S.notify !== null)
      /** What the account's server offers: read once, after sign-in. Nothing is asked when the server does not offer connected apps. */
      const loadApps = async () => {
        if (S.apps !== null || !S.hasCloud) return
        S.apps = false
        const [cat, mine] = await Promise.all([call('/kybernos-cloud/connections/apps'), call('/kybernos-cloud/connections')])
        if (root === null) return
        if (cat === null || cat.offered !== true || cat.connected !== true || !Array.isArray(cat.apps) || mine === null || mine.offered !== true || mine.connected !== true) return
        const bySlug = new Map(cat.apps.filter((a) => a !== null && typeof a === 'object' && typeof a.slug === 'string' && a.needsApiKey !== true).map((a) => [a.slug, a]))
        for (const c of Array.isArray(mine.connections) ? mine.connections : []) {
          if (c !== null && typeof c === 'object' && c.status === 'active' && bySlug.has(c.toolkit)) S.appState[c.toolkit] = { state: 'active' }
        }
        S.apps = { cat: bySlug, entitled: mine.entitled !== false }
        if (current() === 'apps' || (current() === 'goal' && !S.goalAnswered)) render(false)
      }
      const appName = (slug) => { const a = appsList().find((x) => x.slug === slug); return a !== undefined ? a.name : slug }
      const appsReply = () => {
        const done = appsList().filter((a) => S.appState[a.slug] !== undefined && S.appState[a.slug].state === 'active').map((a) => a.name).concat(S.keysAdded)
        return done.length > 0 ? done.join(', ') : T('apps.skip')
      }
      /** One app connected: the server starts it, the page it names opens in a new tab, and the state is asked again every 5 s for 5 minutes. */
      const linkApp = async (slug) => {
        S.appState[slug] = { state: 'linking' }
        render(false)
        const r = await call('/kybernos-cloud/connections/link', 'POST', { toolkit: slug })
        if (root === null || current() !== 'apps') return
        if (r === null || r.ok !== true || r.connection === null || typeof r.connection !== 'object' || typeof r.connection.id !== 'string') {
          const why = r !== null && r.error === 'connection_limit' ? (r.entitled === false ? 'plan' : 'limit') : 'failed'
          if (why === 'plan') S.apps.entitled = false
          S.appState[slug] = { state: why }
          render(false)
          return
        }
        const url = webUrl(r.redirectUrl)
        S.appState[slug] = { state: r.connection.status === 'active' ? 'active' : 'pending', id: r.connection.id, url: url, until: Date.now() + 300000 }
        if (url !== null && S.appState[slug].state === 'pending') { try { win.open(url, '_blank', 'noopener,noreferrer') } catch (e) { /* the card keeps a button that opens it */ } }
        render(false)
        pollApps()
      }
      const pollApps = () => {
        const waiting = Object.keys(S.appState).filter((k) => S.appState[k].state === 'pending')
        if (waiting.length === 0) return
        later('apps', async () => {
          for (const slug of waiting) {
            const st = S.appState[slug]
            if (st === undefined || st.state !== 'pending') continue
            const r = await call('/kybernos-cloud/connections/item?id=' + encodeURIComponent(st.id))
            if (root === null || current() !== 'apps') return
            const status = r !== null && r.ok === true && r.connection !== null && typeof r.connection === 'object' ? r.connection.status : null
            if (status === 'active') S.appState[slug] = { state: 'active' }
            else if (status === 'failed' || status === 'expired' || status === 'disabled' || Date.now() > st.until) S.appState[slug] = { state: 'failed' }
          }
          render(false)
          pollApps()
        }, 5000)
      }
      const turnOnNotify = async () => {
        let said = 'default'
        try { said = await win.Notification.requestPermission() } catch (e) { said = 'denied' }
        if (root === null) return
        S.notify = said === 'granted' ? 'on' : 'no'
        render(false)
      }
      const notifyDone = () => { S.notifyAnswered = true; next() }
      const appsDone = () => { stop('apps'); S.appsAnswered = true; next() }
      const appsOn = () => appsList().filter((a) => S.appState[a.slug] !== undefined && S.appState[a.slug].state === 'active').length
      const appRow = (a) => {
        const st = S.appState[a.slug] || { state: 'none' }
        const card = h('div', 'kb-ob-app')
        card.setAttribute('data-ob-app', a.slug)
        card.setAttribute('data-state', st.state)
        const logo = h('span', 'kb-ob-app-logo', a.name.slice(0, 1).toUpperCase())
        if (a.logo) {
          const img = h('img', '')
          img.alt = ''
          img.src = '/kybernos-cloud/connections/logo?slug=' + encodeURIComponent(a.slug)
          img.addEventListener('error', () => { if (img.parentNode !== null) img.parentNode.removeChild(img) })
          add(logo, img)
        }
        const sub = KB_OB_APPS.indexOf(a.slug) >= 0 ? T('apps.sub.' + a.slug) : ''
        add(card, logo, add(h('span', 'kb-ob-app-text'), h('b', '', a.name), sub !== '' ? h('small', '', sub) : null))
        if (st.state === 'active') add(card, add(h('span', 'kb-ob-app-on'), icon('check'), h('span', '', T('apps.done'))))
        else if (st.state === 'linking') add(card, waiting(''))
        else if (st.state === 'pending') {
          add(card, h('small', '', T('apps.wait')))
          if (st.url !== null && st.url !== undefined) add(card, ext(T('apps.open'), st.url))
        } else {
          const go = (st.state === 'failed' ? second : primary)(st.state === 'failed' ? T('retry') : T('apps.connect'), () => linkApp(a.slug))
          go.setAttribute('data-ob-connect', a.slug)
          if (st.state === 'failed') add(card, note(T('apps.failed'), 'bad'))
          if (st.state === 'limit') { go.disabled = true; add(card, note(T('apps.limit'))) }
          add(card, go)
        }
        return card
      }
      const appsChoices = () => {
        const box = h('div', 'kb-ob-stack')
        const base = baseApps()
        const more = fieldApps()
        if (S.apps !== null && S.apps !== false && !S.apps.entitled) return add(box, note(T('apps.plan')))
        const group = (title, list, grid) => (list.length === 0 ? null : add(h('div', 'kb-ob-app-group'), h('div', 'kb-ob-sub', title), add(h('div', grid ? 'kb-ob-app-grid' : 'kb-ob-stack'), ...list.map(appRow))))
        add(box,
          group(T('apps.g.mail'), base.filter((a) => a.slug === 'gmail' || a.slug === 'outlook'), false),
          group(T('apps.g.cal'), base.filter((a) => a.slug === 'googlecalendar' || a.slug === 'calendly'), false),
          group(T('apps.g.field', { name: fieldName() }), more, true))
        return add(box, note(T('apps.via'), 'fine'), note(T('apps.more'), 'fine'))
      }
      const notifyChoices = () => {
        const box = h('div', 'kb-ob-stack')
        const card = h('div', 'kb-ob-notif')
        card.setAttribute('aria-hidden', 'true')
        add(card, add(h('span', 'kb-ob-notif-ic'), brand()), add(h('div', ''), add(h('div', 'kb-ob-notif-hd'), h('b', '', 'Kybernos'), h('small', '', T('notify.now'))), h('div', '', T('notify.sample'))))
        add(box, card)
        if (S.notify === 'on') add(box, note(T('apps.notify.ok'), 'good'))
        else if (S.notify === 'no') add(box, note(T('apps.notify.no')))
        return add(box, note(T('notify.note'), 'fine'))
      }
      /** Signed in: the account's card, its model, and the way to another provider's key (the mockup's « Compte Kybernos prêt »). */
      const signedView = () => {
        const card = h('section', 'kb-ob-ready')
        const model = S.picked !== null && typeof S.picked.model === 'string' && !/(^|\/)auto$/.test(S.picked.model) ? S.picked.model : null
        const body = add(h('div', 'kb-ob-ready-body'),
          add(h('div', ''), h('b', '', T('ready.t')), S.accountEmail !== null ? note(S.accountEmail) : null),
          add(h('div', 'kb-ob-ready-model'), h('span', 'kb-ob-note', T('ready.model')), h('span', 'kb-ob-pill', model !== null ? model : T('ready.auto')), model === null ? h('span', 'kb-ob-badge', T('ready.reco')) : null))
        for (const name of S.keysAdded) add(body, note(T('apps.keyed', { name: name }), 'good'))
        if (modelsSeam() !== null) {
          const k = link(T('ready.key'), () => { S.provider = 'openai'; S.keyMsg = null; S.keyDraft = ''; show('key') })
          k.setAttribute('data-ob-addkey', '')
          add(body, k)
        }
        return add(card, add(h('span', 'kb-ob-okic'), icon('check')), body)
      }

      /* ── the thread ── */
      /** The line under the greeting: why the person is asked, or what the screen they opened is for. */
      const hiLine = () => {
        if (S.appAccount && S.hasCloud) return 'hi.step'
        if (S.view === 'other' || S.view === 'local' || S.view === 'installing') return 'hi.s.key'
        return byMail() ? 'hi.s.mail' : 'hi.s'
      }
      const footBtn = (main, label, onClick, id) => { const b = main ? primary(label, onClick) : button('kb-ob-btn kb-ob-ghost', label, onClick); b.setAttribute('data-ob-foot', id); return b }
      const laterBtn = () => footBtn(false, T('foot.later'), skipAll, 'later')
      /** The last step's « Not now »: the field's kit is kept, the chat opens with no first request. */
      const kitFoot = () => [footBtn(false, T('foot.later'), () => quietKit(() => finalize(null, '')), 'kit-later')]
      const turnOf = (id) => {
        if (id === 'signin' && S.signedCard && S.view === null) return { say: [null, T('ready.say')], reply: S.conn, choices: signedView, foot: () => [footBtn(true, T('cont'), next, 'signed-next')] }
        if (id === 'signin') return { say: [T('hi.t'), T(hiLine())], reply: S.conn, choices: () => (S.view === null ? signinView() : modelView()) }
        if (id === 'field') {
          const dom = S.lookDomain || lookAddress().split('@').pop()
          const line = S.fieldAnswered ? T('field.s')
            : S.lookup === 'wait' ? T('look.wait', { domain: dom })
              : S.lookup !== null && typeof S.lookup === 'object' ? T('look.found')
                : S.understood !== null ? T('desc.right')
                  : describing() ? (S.lookMiss ? T('look.none', { domain: dom }) : T('desc.ask'))
                    : T('field.s')
          return { pre: S.kitOnly ? [] : [[T('about.hi'), T('about.hi.s')]], say: [T('field.t'), line], reply: S.fieldAnswered ? fieldName() : null, choices: fieldChoices }
        }
        if (id === 'goal') {
          const goalFoot = () => { const go = footBtn(true, T('cont'), goalsDone, 'goal-next'); go.disabled = S.goals.length === 0; return [laterBtn(), go] }
          return { say: S.kitOnly ? [T('goal.t'), T('goal.many')] : [T('who.t'), ''], reply: S.goalAnswered ? goalName() : null, choices: goalChoices, foot: goalFoot }
        }
        if (id === 'apps') {
          const appsFoot = () => {
            const n = appsOn()
            const go = footBtn(true, n > 0 ? T('apps.n', { n: String(n) }) : T('cont'), appsDone, 'apps-next')
            go.setAttribute('data-ob-first', 'apps-next')
            if (n > 0) return [go]
            go.disabled = true
            return [footBtn(false, T('apps.none'), appsDone, 'apps-skip'), go]
          }
          return { say: [T('apps.t'), T('apps.s')], reply: S.appsAnswered ? appsReply() : null, choices: appsChoices, foot: appsFoot }
        }
        if (id === 'notify') {
          const notifyFoot = () => {
            if (S.notify !== null) return [footBtn(true, T('cont'), notifyDone, 'notify-next')]
            const on = footBtn(true, T('apps.notify.on'), turnOnNotify, 'notify-on')
            on.setAttribute('data-ob-notify', '')
            return [footBtn(false, T('foot.later'), notifyDone, 'notify-no'), on]
          }
          return { say: [null, T('notify.say'), T('notify.q')], reply: S.notify === 'on' ? T('apps.notify.ok') : T('foot.later'), choices: notifyChoices, foot: notifyFoot }
        }
        return { say: [null, T(S.kitOnly ? 'kit.s' : 'task.t')], reply: null, choices: kitChoices, foot: S.kitOnly || !canAnswer() ? undefined : kitFoot }
      }
      /** The steps the dots count: the questions about the person are one step, as in the mockup. */
      const STAGES = ['signin', 'about', 'apps', 'notify', 'kit']
      const groupOf = (id) => (id === 'field' || id === 'goal' ? 'about' : id)
      const avatar = () => add(h('span', 'kb-ob-avatar'), brand())
      /** One bubble of Kaby: a bold lead, the sentence, and a bold question at the end. */
      const bubble = (b) => {
        const el = h('div', 'kb-ob-bub')
        const parts = [[b[0], 'b'], [b[1], 'span'], [b[2], 'b']].filter((x) => typeof x[0] === 'string' && x[0] !== '')
        parts.forEach((x, i) => add(el, h(x[1], '', (i > 0 ? ' ' : '') + x[0])))
        return el
      }
      const sayRow = (bubbles) => add(h('div', 'kb-ob-says'), ...bubbles.map((b) => add(h('div', 'kb-ob-say'), avatar(), add(h('div', 'kb-ob-bubbles'), bubble(b)))))
      const thread = () => {
        const list = h('div', 'kb-ob-thread')
        // One step on screen at a time, with what was said in it: the person's questions are one step, the rest one each.
        const step = groupOf(current())
        S.history.forEach((id, i) => {
          if (groupOf(id) !== step) return
          const last = i === S.history.length - 1
          const turn = turnOf(id)
          const sec = h('section', 'kb-ob-turn' + (S.drawn.has(id) ? '' : ' kb-ob-in'))
          sec.setAttribute('data-turn', id)
          if (last && S.typing) { add(list, add(sec, add(h('div', 'kb-ob-say'), avatar(), add(h('div', 'kb-ob-bub kb-ob-typing'), h('i'), h('i'), h('i'), h('span', 'kb-ob-sr', T('typing')))))); return }
          S.drawn.add(id)
          add(sec, sayRow((Array.isArray(turn.pre) ? turn.pre : []).concat([turn.say])))
          if (last) add(sec, add(h('div', 'kb-ob-choices'), turn.choices()))
          else if (typeof turn.reply === 'string' && turn.reply !== '') {
            const pill = button('kb-ob-reply', turn.reply, () => editTurn(id))
            pill.setAttribute('title', T('edit'))
            pill.setAttribute('aria-label', turn.reply + ' · ' + T('edit'))
            add(sec, add(h('div', 'kb-ob-mine'), pill))
          }
          add(list, sec)
        })
        return list
      }
      /** « Skip » goes straight to the real new chat; the field picked on the way is neither applied nor kept (owner, 2026-11-26). */
      const skipAll = () => { stop('poll'); stop('pace'); dropPairing(); S.typing = false; S.field = null; S.fieldAnswered = false; finalize(null, '') }
      /** The app's own « Report a problem » form (KbFeedbackForm) answers a probe by cancelling it; a page without it shows no button. */
      const feedbackHere = () => {
        try { const probe = new win.CustomEvent('kybernos:menu:feedback', { cancelable: true, detail: { probe: true } }); return win.dispatchEvent(probe) === false } catch (e) { return false }
      }
      const openFeedback = () => { try { win.dispatchEvent(new win.Event('kybernos:menu:feedback')) } catch (e) { /* the form is gone */ } }
      const header = () => {
        const top = h('header', 'kb-ob-top')
        add(top, add(h('div', 'kb-ob-name'), brand(), h('b', '', 'Kybernos')))
        add(top, S.standalone || S.splash ? h('span', '') : progressDots())
        const right = h('div', 'kb-ob-actions')
        const sel = h('select', 'kb-ob-lang')
        sel.setAttribute('aria-label', T('langs'))
        sel.setAttribute('data-ob-keep', 'lang')
        for (const l of KB_OB_LANGS) { const o = h('option', '', l.id.toUpperCase()); o.value = l.id; o.title = l.name; if (l.id === S.lang) o.selected = true; add(sel, o) }
        sel.addEventListener('change', () => { S.lang = sel.value; S.task = S.customGoal !== '' ? S.task : kbObStarterOf(S.lang, pack(), S.goals, ''); render(false) })
        if (feedbackHere()) {
          const bug = button('kb-ob-top-btn', T('report'), openFeedback, 'bug')
          bug.setAttribute('data-ob-keep', 'report')
          add(right, bug)
        }
        add(right, sel)
        if (S.standalone) add(right, button('kb-ob-top-btn', T('close'), () => { dropPairing(); close() }))
        return add(top, right)
      }
      /** The five steps as dots: done, now, or passed over (a step with nothing to offer). */
      const progressDots = () => {
        const at = STAGES.indexOf(groupOf(current()))
        const seen = S.history.map(groupOf)
        const dots = h('div', 'kb-ob-progress')
        dots.setAttribute('role', 'img')
        dots.setAttribute('aria-label', T('dots', { n: String(Math.max(1, at + 1)), all: String(STAGES.length) }))
        STAGES.forEach((g, i) => add(dots, h('i', i === at ? 'kb-ob-now' : (i < at ? (g === 'signin' || seen.indexOf(g) >= 0 ? 'kb-ob-done' : 'kb-ob-skip') : ''))))
        return dots
      }
      /** The foot of every question: Back to the previous question, and « Not now », which goes straight to the chat. */
      const foot = () => {
        const bar = h('footer', 'kb-ob-foot')
        const at = S.history.length
        const prev = at > 1 ? S.history[at - 2] : null
        if (prev === 'field' || prev === 'goal' || prev === 'apps' || prev === 'notify') {
          const back = button('kb-ob-btn kb-ob-ghost', T('foot.back'), () => editTurn(prev))
          back.setAttribute('data-ob-foot', 'back')
          add(bar, back)
        } else add(bar, h('span', ''))
        // On the right, what this step asks: « Not now » (straight to the chat), and its own « Continue » when it has one.
        const right = h('div', 'kb-ob-foot-r')
        const turn = current() !== null && !S.typing ? turnOf(current()) : null
        if (turn !== null && typeof turn.foot === 'function') add(right, ...turn.foot())
        else if (S.fieldAnswered === true || current() !== 'signin') add(right, laterBtn())
        return add(bar, right)
      }
      /** The welcome: what Kaby does, in four promises, and one button. It waits for the person (owner, 2026-12-03). */
      const splash = () => {
        const box = h('section', 'kb-ob-splash')
        box.setAttribute('tabindex', '-1')
        const promises = h('div', 'kb-ob-promises')
        for (const [n, ico] of [['1', 'zap'], ['2', 'clock'], ['3', 'monitor'], ['4', 'shield']]) {
          add(promises, add(h('div', 'kb-ob-promise'), icon(ico), h('b', '', T('wel.p' + n)), h('p', '', T('wel.p' + n + '.s'))))
        }
        const go = primary(T('start'), endSplash)
        go.setAttribute('data-ob-first', 'start')
        const online = button('kb-ob-link', T('online.link'), () => { stop('splash'); S.online = true; S.onlineNote = null; render(true) })
        online.setAttribute('data-ob-first', 'online')
        add(box, add(h('div', 'kb-ob-mark'), brand(), h('b', 'kb-ob-wordmark', 'Kybernos')), h('h1', '', T('wel.h')), promises, go, online)
        return box
      }
      /** Where the account's web app is (the page that makes a cloud computer), when this page knows it. */
      const accountPage = () => {
        try { return typeof kbServer !== 'undefined' && kbServer !== null && webUrl(kbServer.web) !== null ? kbServer.web.replace(/\/+$/, '') + '/account#computers' : null } catch (e) { return null }
      }
      /** « I already have Kybernos online »: the person's own cloud computer, opened in the browser by the host's single-use link. Nothing of this computer goes there. */
      const openOnline = () => {
        if (S.onlineBusy) return
        // The tab is taken at the click (a popup blocker lets only that through); the address is put in it once the host answered.
        let tab = null
        try { tab = win.open('', '_blank'); if (tab !== null) tab.opener = null } catch (e) { tab = null }
        S.onlineBusy = true
        S.onlineNote = null
        render(false)
        call('/kybernos-cloud/computer/open', 'POST', {}).then((j) => {
          S.onlineBusy = false
          const ok = j !== null && typeof j === 'object' && j.ok === true && webUrl(j.url) !== null
          if (ok) { try { if (tab !== null) tab.location.href = j.url; else win.open(j.url, '_blank', 'noopener') } catch (e) { /* the tab was closed */ } }
          else if (tab !== null) { try { tab.close() } catch (e) { /* already gone */ } }
          const why = j !== null && typeof j === 'object' ? String(j.error || '') : ''
          S.onlineNote = ok ? ['online.opened', 'good'] : why === 'no_computer' ? ['online.none', 'bad'] : why === 'not_connected' ? ['online.signedout', 'bad'] : ['online.err', 'bad']
          render(false)
        })
      }
      const onlinePage = () => {
        const box = h('section', 'kb-ob-online')
        box.setAttribute('tabindex', '-1')
        add(box, h('h2', '', T('online.t')))
        add(box, add(h('div', 'kb-ob-online-card'),
          add(h('div', ''), h('b', '', T('online.here')), h('p', 'kb-ob-note', T('online.here.s'))),
          add(h('div', ''), h('b', '', T('online.there')), h('p', 'kb-ob-note', T('online.there.s')))))
        const signedOut = S.onlineNote !== null && S.onlineNote[0] === 'online.signedout'
        const go = signedOut
          ? primary(T('online.signin'), () => { S.online = false; S.onlineNote = null; endSplash() })
          : primary(T('online.open'), openOnline)
        go.setAttribute('data-ob-first', signedOut ? 'online-signin' : 'online-open')
        go.disabled = S.onlineBusy
        add(box, go)
        if (S.onlineNote !== null) add(box, note(T(S.onlineNote[0]), S.onlineNote[1]))
        add(box, h('p', 'kb-ob-note', T('online.keep')))
        const make = accountPage()
        if (make !== null) {
          const a = h('a', 'kb-ob-link', T('online.make'))
          a.href = make
          a.target = '_blank'
          a.rel = 'noopener noreferrer'
          add(box, add(h('p', 'kb-ob-note'), a))
        }
        const back = button('kb-ob-btn kb-ob-ghost', T('foot.back'), () => { S.online = false; S.onlineNote = null; render(true) })
        back.setAttribute('data-ob-foot', 'online-back')
        return [box, add(h('footer', 'kb-ob-foot'), back, h('span', ''))]
      }
      const endSplash = () => { if (!S.splash) return; stop('splash'); S.splash = false; render(true) }

      /** « Add your API key » is a page of its own: a way back, and nothing else around it. */
      const keyPage = () => {
        const back = button('kb-ob-back', '\u2190', () => show(S.view === 'providers' ? 'key' : (keyAside() ? null : 'other')))
        back.setAttribute('aria-label', T('cancel'))
        return add(h('div', 'kb-ob-page'), back, modelView())
      }

      /** The newest message at the top of the reading column (as far as the column scrolls). */
      const toNewest = () => {
        const main = root !== null ? root.querySelector('.kb-ob-main') : null
        const all = main !== null ? main.querySelectorAll('.kb-ob-turn') : []
        if (all.length > 1) main.scrollTop = Math.max(0, main.scrollTop + all[all.length - 1].getBoundingClientRect().top - main.getBoundingClientRect().top - 12)
      }

      const render = (focus) => {
        if (root === null) return
        const L = KB_OB_LANGS.find((l) => l.id === S.lang) || KB_OB_LANGS[0]
        const keep = doc.activeElement !== null && root.contains(doc.activeElement) ? doc.activeElement.getAttribute('data-ob-keep') : null
        const old = root.querySelector('.kb-ob-main')
        const scrolled = old !== null ? old.scrollTop : 0
        root.setAttribute('dir', L.rtl ? 'rtl' : 'ltr')
        root.setAttribute('lang', L.id)
        root.setAttribute('aria-label', T('wel.t'))
        root.setAttribute('data-field', S.field !== null && S.fieldAnswered ? S.field : '')
        const step = current()
        const paged = S.view === 'key' || S.view === 'providers'
        root.setAttribute('data-step', step === null ? '' : step)
        // Whether Back has somewhere to go (the same cases as Escape below): the phone shell reads it, so that Back on the first step stays the app's.
        if (S.splash || (S.view !== null && S.view !== 'wait') || S.standalone || S.history.length > 1) root.setAttribute('data-kb-ob-back', '')
        else root.removeAttribute('data-kb-ob-back')
        while (root.firstChild !== null) root.removeChild(root.firstChild)
        const style = h('style', '')
        style.textContent = kbObAccentCss(S.packs)
        add(root, style)
        if (S.splash && S.online) { const parts = onlinePage(); add(root, header(), ...parts); if (focus === true) parts[0].focus({ preventScroll: true }); return }
        if (S.splash) { const s = splash(); add(root, header(), s); if (focus === true) s.focus({ preventScroll: true }); return }
        if (!paged) add(root, header())
        const body = h('div', 'kb-ob-body')
        const main = h('main', 'kb-ob-main')
        const alone = S.standalone
        add(main, paged ? keyPage() : thread())
        add(body, main)
        add(root, body)
        if (!alone && !paged && S.view === null) add(root, foot())
        const live = h('div', 'kb-ob-sr')
        live.setAttribute('aria-live', 'polite')
        add(root, live)
        const turn = current() !== null ? turnOf(current()) : null
        if (turn !== null && !S.typing && focus === true) win.setTimeout(() => { live.textContent = [turn.say[0], turn.say[1]].filter((x) => typeof x === 'string').join(' ') }, 30)
        // The newest message and its choices stay in view; a redraw of the same one does not move the page.
        if (focus === true) {
          const sections = main.querySelectorAll('.kb-ob-turn')
          const lastSec = sections.length > 0 ? sections[sections.length - 1] : null
          toNewest()
          const scope = lastSec !== null ? lastSec.querySelector('.kb-ob-choices') : main
          if (scope !== null) {
            const first = scope.querySelector('[data-ob-first]:not([disabled])') || scope.querySelector('button:not([disabled]),input:not([disabled])')
            // On a phone a focused field would raise the keyboard over the question: only buttons take the focus there.
            if (first !== null && !(S.phone && first.tagName === 'INPUT')) first.focus({ preventScroll: true })
          }
        } else {
          main.scrollTop = scrolled
          if (keep !== null) { const el = root.querySelector('[data-ob-keep="' + keep + '"]'); if (el !== null) el.focus({ preventScroll: true }) }
        }
      }

      /* ── open and close ── */
      const close = () => {
        for (const name of Object.keys(timers)) stop(name)
        S.keyDraft = ''
        S.signing = false
        if (keyHandler !== null) { try { doc.removeEventListener('keydown', keyHandler, true) } catch (e) { /* gone */ } keyHandler = null }
        if (faceHandler !== null) { try { win.removeEventListener('kb-kaby-profile', faceHandler) } catch (e) { /* gone */ } faceHandler = null }
        const el = root
        root = null
        if (el !== null) {
          const drop = () => { try { el.remove() } catch (e) { /* gone */ } }
          if (reduced() || !finished) drop(); else { el.classList.add('kb-ob-leaving'); win.setTimeout(drop, 240) }
        }
        if (typeof env.onClose === 'function') env.onClose()
      }
      const open = (init) => {
        S.lang = init.lang
        S.dark = init.dark === true
        S.ready = init.ready
        S.hasCloud = init.hasCloud === true
        S.hasLocal = init.hasLocal === true
        S.machine = init.machine !== undefined ? init.machine : null
        S.social = init.social !== undefined ? init.social : null
        S.emailCode = init.emailCode === true
        S.legal = init.legal !== undefined ? init.legal : null
        S.appAccount = init.appAccount === true
        S.packs = Array.isArray(init.packs) ? init.packs : []
        S.accountEmail = typeof init.accountEmail === 'string' ? init.accountEmail : null
        S.accountModels = typeof init.accountModels === 'number' ? init.accountModels : null
        S.memoryId = typeof init.memoryId === 'string' ? init.memoryId : null
        S.saved = init.saved !== undefined && init.saved !== null ? init.saved : {}
        S.guidance = typeof S.saved.guidance === 'string' ? S.saved.guidance : null
        S.mode = KB_OB_MODES.indexOf(S.saved.uiMode) >= 0 ? S.saved.uiMode : null
        S.agents = KB_OB_PRESETS.indexOf(S.saved.agents) >= 0 ? S.saved.agents : null
        S.theme = typeof S.saved.theme === 'string' ? S.saved.theme : null
        S.standalone = init.standalone === true
        S.kitOnly = S.standalone && init.kitOnly === true
        // A kit asked for one field by name (the Theme page) installs it and leaves the look and the saved field alone.
        S.kitAlone = S.kitOnly && typeof init.kitDomain === 'string'
        S.phone = init.phone === true
        S.firstRun = !S.standalone && S.saved.firstRun === true
        if (S.kitOnly) {
          S.history = ['field']
          const p = kbObPackOf(S.packs, S.kitAlone ? init.kitDomain : S.saved.domain)
          if (p !== null) {
            // The saved words and goals are the saved field's: for another field the goal is asked first, and so it is for a kit asked by name with no goal saved
            // (the question would otherwise sit there with no answer above the kit).
            const mine = p.id === S.saved.domain && !(S.kitAlone && !(Array.isArray(S.saved.goals) && S.saved.goals.length > 0))
            S.field = p.id; S.fieldAnswered = true; S.customField = mine && typeof S.saved.customField === 'string' ? S.saved.customField : ''
            S.goals = mine && Array.isArray(S.saved.goals) ? S.saved.goals.slice() : []
            S.goalAnswered = mine
            S.history = mine ? ['field', 'goal', 'kit'] : ['field', 'goal']
          }
        } else if (S.standalone) S.history = ['signin']
        else if (S.ready !== null) { S.history = ['field'] }
        else S.history = ['signin']
        // The splash is the very first run's, in a browser: never for someone already set up, on a replay, or in the phone app (which has its own).
        S.splash = S.firstRun && !S.phone && S.ready === null
        root = h('div', 'kb-ob' + (S.dark ? ' kb-ob-dark' : '') + (S.phone ? ' kb-ob-phone' : '') + (S.standalone ? ' kb-ob-alone' : ''))
        root.setAttribute('role', 'dialog')
        root.setAttribute('aria-modal', 'true')
        keyHandler = (ev) => {
          // The sign-in page is above: its keys are its own.
          if (root === null || S.signing === true) return
          // The welcome has more than one way now (« I already have Kybernos online », the top bar): a key on one of them is that control's,
          // Enter or Space anywhere else starts, and the online page's Escape goes back to the welcome.
          if (S.splash) {
            if (S.online) { if (ev.key === 'Escape') { ev.stopPropagation(); S.online = false; S.onlineNote = null; render(true) } return }
            const t = ev.target
            if (t !== null && t !== undefined && typeof t.closest === 'function' && t.closest('button, a, select, input, textarea') !== null) return
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); endSplash() }
            return
          }
          if (ev.key !== 'Escape') return
          ev.stopPropagation()
          // A first run is never abandoned by a stray key: Escape closes what was opened on its own, and otherwise only steps back.
          if (S.view !== null && S.view !== 'wait') show(S.view === 'other' || (keyAside() && S.view === 'key') ? null : (keyAside() ? 'key' : 'other'))
          else if (S.standalone) close()
          else if (S.history.length > 1) editTurn(S.history[S.history.length - 2])
        }
        doc.addEventListener('keydown', keyHandler, true)
        // Kaby's name and face, read after the page opened or changed while it shows: drawn again.
        faceHandler = () => { if (root !== null && !S.splash) render(false) }
        try { win.addEventListener('kb-kaby-profile', faceHandler) } catch (e) { faceHandler = null }
        try { doc.body.appendChild(root) } catch (e) { root = null; return false }
        render(true)
        if (current() === 'kit') kitLoad()
        return true
      }
      return { open, close, state: S }
    }

    /** The checked domain packs the host serves, or an empty list (an older host, a route that does not answer). */
    const kbObGet = async (env, path) => {
      try {
        const ctl = typeof env.window.AbortController === 'function' ? new env.window.AbortController() : null
        const timer = ctl !== null ? env.window.setTimeout(() => ctl.abort(), 2500) : null
        const res = await env.fetch(path, { cache: 'no-store', signal: ctl !== null ? ctl.signal : undefined })
        if (timer !== null) env.window.clearTimeout(timer)
        return await res.json()
      } catch (e) { return null }
    }
    const kbObLoadPacks = async (env) => {
      const j = await kbObGet(env, '/kybernos/domains')
      return j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.packs) ? j.packs : []
    }
    /** What decides the shape of the conversation before it opens: is there already a model, and which ways in are on offer. */
    const kbObProbe = async (env) => {
      const both = await Promise.all([kbObGet(env, '/kybernos-cloud/status'), kbObGet(env, '/modeles-locaux/machine')])
      const cloud = both[0]
      const local = both[1]
      const hasCloud = cloud !== null && typeof cloud === 'object' && cloud.ok === true
      const machine = local !== null && typeof local === 'object' && local.ok === true && local.machine !== undefined ? local.machine : null
      const out = { hasCloud, hasLocal: machine !== null, machine, ready: null, accountEmail: null, accountModels: null, social: null, emailCode: false, legal: null }
      if (hasCloud && cloud.connected === true) {
        out.ready = 'cloud'
        const st = cloud.state !== undefined && cloud.state !== null && typeof cloud.state === 'object' ? cloud.state : {}
        if (st.user !== undefined && st.user !== null && typeof st.user.email === 'string') out.accountEmail = st.user.email
        if (st.models !== undefined && st.models !== null && typeof st.models.count === 'number') out.accountModels = st.models.count
      } else {
        if (machine !== null && machine.ollama !== undefined && machine.ollama !== null && Array.isArray(machine.ollama.models) && machine.ollama.models.length > 0) out.ready = 'local'
        if (hasCloud) {
          const so = await kbObGet(env, '/kybernos-cloud/sign-in-options')
          if (so !== null && so.ok === true) out.social = { google: so.google === true, apple: so.apple === true }
          out.emailCode = so !== null && so.ok === true && so.email === true
          if (out.emailCode) {
            const legal = await kbObGet(env, '/kybernos-cloud/legal')
            if (legal !== null && legal.ok === true) out.legal = { terms: legal.terms, privacy: legal.privacy }
          }
        }
      }
      return out
    }
    // KB-OB-UI-END

    // The way to open « a way to a model » on its own (the chat's cards call it); set by the boot below.
    let kbObStandaloneOpen = null
