(() => {
  const cfg = window.JIPJIP_CONFIG || {};
  const apiBase = (cfg.API_BASE_URL || '').replace(/\/$/, '');
  const $ = id => document.getElementById(id);
  let mode = 'login', lang = 'km', currentUser = null;
  const words = {
    km:{welcomeTitle:'ស្វាគមន៍មកកាន់ JiPJiP',welcomeText:'ភ្ជាប់ទំនាក់ទំនងជាមួយមិត្តភក្តិរបស់អ្នក។',login:'ចូលគណនី',signup:'បង្កើតគណនី',fullName:'ឈ្មោះពេញ',email:'អ៊ីមែល',password:'ពាក្យសម្ងាត់',logout:'ចាកចេញ',authNote:'ការចុះឈ្មោះត្រូវការផ្ទៀងផ្ទាត់អ៊ីមែល។',yourSpace:'កន្លែងផ្ទាល់ខ្លួន',connected:'បានភ្ជាប់',starterTitle:'JiPJiP កំពុងរៀបចំ',starterText:'នេះជាគ្រោងកម្មវិធីដំបូង។ មុខងារមិត្តភក្តិ Chat និងផែនទីនឹងត្រូវភ្ជាប់ជាបន្តបន្ទាប់។',map:'ផែនទី',mapDesc:'ចែករំលែកទីតាំងដោយដៃ និងកំណត់ពេលផុតកំណត់។',friends:'មិត្តភក្តិ',friendsDesc:'ស្វែងរកមិត្តតាម Username ឬ User ID។',chat:'សារ',chatDesc:'ផ្ញើសារ រូបភាព និងសារសំឡេង។',notifications:'ការជូនដំណឹង',notificationsDesc:'គ្រប់គ្រងការជូនដំណឹងរបស់អ្នក។',comingSoon:'កំពុងរៀបចំ',account:'គណនី',refresh:'ធ្វើបច្ចុប្បន្នភាព'},
    en:{welcomeTitle:'Welcome to JiPJiP',welcomeText:'Stay connected with your friends.',login:'Log in',signup:'Create account',fullName:'Full name',email:'Email',password:'Password',logout:'Log out',authNote:'Sign-up requires email verification.',yourSpace:'YOUR SPACE',connected:'Connected',starterTitle:'JiPJiP is getting ready',starterText:'This is the initial app foundation. Friends, chat, and map features will be connected in later releases.',map:'Map',mapDesc:'Share a one-time location with an expiry.',friends:'Friends',friendsDesc:'Find friends by username or user ID.',chat:'Chat',chatDesc:'Send text, images, and voice messages.',notifications:'Notifications',notificationsDesc:'Manage your notification preferences.',comingSoon:'Coming soon',account:'Account',refresh:'Refresh'}
  };
  function say(key){return words[lang][key] || key;}
  function message(text, good=false){$('authMessage').style.color=good?'#168c66':'#b34a43';$('authMessage').textContent=text;}
  function setMode(next){mode=next;$('nameWrap').classList.toggle('hidden',mode==='login');$('showLogin').classList.toggle('active',mode==='login');$('showSignup').classList.toggle('active',mode==='signup');$('submitAuth').textContent=say(mode);$('password').autocomplete=mode==='login'?'current-password':'new-password';message('');}
  function setLanguage(next){lang=next;document.documentElement.lang=lang;$('languageBtn').textContent=lang==='km'?'English':'ខ្មែរ';document.querySelectorAll('[data-i18n]').forEach(el=>el.textContent=say(el.dataset.i18n));$('submitAuth').textContent=say(mode);}
  function showSession(user){currentUser=user;$('welcome').classList.add('hidden');$('app').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('userEmail').textContent=user.email||'';$('userId').textContent='User ID: '+user.id;$('helloTitle').textContent=(user.user_metadata?.full_name||user.email||'JiPJiP')+'!';}
  function clearSession(){currentUser=null;sessionStorage.removeItem('jipjip_session');$('app').classList.add('hidden');$('welcome').classList.remove('hidden');$('logoutBtn').classList.add('hidden');}
  async function api(path, options={}) {
    const response=await fetch(apiBase+path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
    const data=await response.json().catch(()=>({error:'Unexpected server response'}));
    if(!response.ok)throw new Error(data.error||('Request failed ('+response.status+')'));
    return data;
  }
  async function loadSession(){
    const saved=sessionStorage.getItem('jipjip_session');
    if(!saved)return;
    try{
      const session=JSON.parse(saved);
      if(!session.access_token)throw new Error('Invalid session');
      const data=await api('/api/me',{headers:{Authorization:'Bearer '+session.access_token}});
      showSession({...data.user,user_metadata:{full_name:data.profile?.full_name||''}});
    }catch(error){sessionStorage.removeItem('jipjip_session');message(lang==='km'?'សូមចូលគណនីម្ដងទៀត។':'Please log in again.');}
  }
  $('showLogin').addEventListener('click',()=>setMode('login'));
  $('showSignup').addEventListener('click',()=>setMode('signup'));
  $('languageBtn').addEventListener('click',()=>setLanguage(lang==='km'?'en':'km'));
  $('authForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const email=$('email').value.trim(),password=$('password').value;
    const fullName=$('fullName').value.trim();
    if(!apiBase){message('API_BASE_URL is not configured.');return;}
    if(mode==='signup'&&!fullName){message(lang==='km'?'សូមបញ្ចូលឈ្មោះពេញ។':'Please enter your full name.');return;}
    if(password.length<8){message(lang==='km'?'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។':'Password must be at least 8 characters.');return;}
    $('submitAuth').disabled=true;message('');
    try{
      const data=await api(mode==='signup'?'/api/auth/register':'/api/auth/login',{method:'POST',body:JSON.stringify(mode==='signup'?{email,password,fullName}:{email,password})});
      if(data.session?.access_token){sessionStorage.setItem('jipjip_session',JSON.stringify(data.session));showSession({...data.user,user_metadata:{full_name:fullName}});message(lang==='km'?'ចូលគណនីបានជោគជ័យ។':'Successfully signed in.',true);}
      else if(data.verificationRequired){message(lang==='km'?'បង្កើតគណនីបានហើយ។ សូមពិនិត្យអ៊ីមែលដើម្បីផ្ទៀងផ្ទាត់ មុនពេលចូលគណនី។':'Account created. Check your email to verify before signing in.',true);}
      else{message(lang==='km'?'សំណើបានបញ្ចប់។':'Request completed.',true);}
    }catch(error){message(error.message||'Authentication failed.');}
    finally{$('submitAuth').disabled=false;}
  });
  $('logoutBtn').addEventListener('click',()=>{clearSession();message(lang==='km'?'បានចាកចេញពីគណនី។':'You have logged out.',true);});
  $('refreshProfile').addEventListener('click',async()=>{
    const saved=sessionStorage.getItem('jipjip_session');
    if(!saved){message(lang==='km'?'សូមចូលគណនីជាមុន។':'Please log in first.');return;}
    try{const session=JSON.parse(saved);const data=await api('/api/me',{headers:{Authorization:'Bearer '+session.access_token}});$('userEmail').textContent=data.user.email||'';$('userId').textContent='User ID: '+data.user.id;$('helloTitle').textContent=(data.profile?.full_name||data.user.email||'JiPJiP')+'!';}
    catch(error){$('userEmail').textContent=error.message;}
  });
  if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
  setLanguage('km');setMode('login');loadSession();
})();