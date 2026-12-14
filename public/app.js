(() => {
  const cfg = window.JIPJIP_CONFIG || {};
  const apiBase = (cfg.API_BASE_URL || '').replace(/\/$/, '');
  const $ = id => document.getElementById(id);
  let mode = 'login', lang = 'km', currentUser = null, currentChatId = null;
  const words = {
    km:{welcomeTitle:'ស្វាគមន៍មកកាន់ JiPJiP',welcomeText:'ភ្ជាប់ទំនាក់ទំនងជាមួយមិត្តភក្តិរបស់អ្នក។',login:'ចូលគណនី',signup:'បង្កើតគណនី',fullName:'ឈ្មោះពេញ',email:'អ៊ីមែល',password:'ពាក្យសម្ងាត់',logout:'ចាកចេញ',authNote:'ការចុះឈ្មោះត្រូវការផ្ទៀងផ្ទាត់អ៊ីមែល។',yourSpace:'កន្លែងផ្ទាល់ខ្លួន',connected:'បានភ្ជាប់',starterTitle:'JiPJiP កំពុងរៀបចំ',starterText:'គណនី JiPJiP របស់អ្នកបានភ្ជាប់ហើយ។ ប្រើផ្នែកមិត្តភក្តិខាងក្រោម ដើម្បីស្វែងរកអ្នកប្រើប្រាស់ និងផ្ញើសំណើមិត្តភាព។',map:'ផែនទី',mapDesc:'ចែករំលែកទីតាំងដោយដៃ និងកំណត់ពេលផុតកំណត់។',friends:'មិត្តភក្តិ',friendsDesc:'ស្វែងរកមិត្តតាម Username ឬ User ID។',chat:'សារ',chatDesc:'ផ្ញើសារ រូបភាព និងសារសំឡេង។',notifications:'ការជូនដំណឹង',notificationsDesc:'គ្រប់គ្រងការជូនដំណឹងរបស់អ្នក។',comingSoon:'កំពុងរៀបចំ',friendsReady:'អាចប្រើបាន',account:'គណនី',refresh:'ធ្វើបច្ចុប្បន្នភាព'},
    en:{welcomeTitle:'Welcome to JiPJiP',welcomeText:'Stay connected with your friends.',login:'Log in',signup:'Create account',fullName:'Full name',email:'Email',password:'Password',logout:'Log out',authNote:'Sign-up requires email verification.',yourSpace:'YOUR SPACE',connected:'Connected',starterTitle:'JiPJiP is getting ready',starterText:'Your JiPJiP account is connected. Use the Friends section below to discover users and send friend requests.',map:'Map',mapDesc:'Share a one-time location with an expiry.',friends:'Friends',friendsDesc:'Find friends by username or user ID.',chat:'Chat',chatDesc:'Send text, images, and voice messages.',notifications:'Notifications',notificationsDesc:'Manage your notification preferences.',comingSoon:'Coming soon',friendsReady:'Available',account:'Account',refresh:'Refresh'}
  };
  function say(key){return words[lang][key] || key;}
  function message(text, good=false){$('authMessage').style.color=good?'#168c66':'#b34a43';$('authMessage').textContent=text;}
  function setMode(next){mode=next;$('nameWrap').classList.toggle('hidden',mode==='login');$('showLogin').classList.toggle('active',mode==='login');$('showSignup').classList.toggle('active',mode==='signup');$('submitAuth').textContent=say(mode);$('password').autocomplete=mode==='login'?'current-password':'new-password';message('');}
  function setLanguage(next){lang=next;document.documentElement.lang=lang;$('languageBtn').textContent=lang==='km'?'English':'ខ្មែរ';document.querySelectorAll('[data-i18n]').forEach(el=>el.textContent=say(el.dataset.i18n));$('submitAuth').textContent=say(mode);}
  function showSession(user){currentUser=user;$('welcome').classList.add('hidden');$('app').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('userEmail').textContent=user.email||'';$('userId').textContent='User ID: '+user.id;$('helloTitle').textContent=(user.user_metadata?.full_name||user.email||'JiPJiP')+'!';loadProfile();loadFriends();loadChats();loadLocationShares();}
  function clearSession(){currentUser=null;sessionStorage.removeItem('jipjip_session');$('app').classList.add('hidden');$('welcome').classList.remove('hidden');$('logoutBtn').classList.add('hidden');}
  async function api(path, options={}) {
    const saved=sessionStorage.getItem('jipjip_session');
    let accessToken='';
    if(saved){try{accessToken=JSON.parse(saved).access_token||'';}catch{}}
    const response=await fetch(apiBase+path,{...options,headers:{'Content-Type':'application/json',...(accessToken?{Authorization:'Bearer '+accessToken}:{}),...(options.headers||{})}});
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
  async function loadProfile(){
    try{const data=await api('/api/me');const p=data.profile||{};$('profileFullName').value=p.full_name||'';$('profileUsername').value=p.username||'';$('profileBio').value=p.bio||'';$('profileProvince').value=p.province||'';$('userEmail').textContent=data.user.email||'';$('userId').textContent='User ID: '+data.user.id;}
    catch(error){$('profileMessage').textContent=error.message;}
  }
  $('profileForm').addEventListener('submit',async e=>{
    e.preventDefault();const button=$('saveProfile');button.disabled=true;$('profileMessage').textContent='';
    try{const data=await api('/api/me/profile',{method:'PATCH',body:JSON.stringify({fullName:$('profileFullName').value.trim(),username:$('profileUsername').value.trim(),bio:$('profileBio').value.trim(),province:$('profileProvince').value.trim()})});$('helloTitle').textContent=(data.profile.full_name||'JiPJiP')+'!';$('profileMessage').style.color='#168c66';$('profileMessage').textContent='បានរក្សាទុក Profile ជោគជ័យ។';}
    catch(error){$('profileMessage').style.color='#b34a43';$('profileMessage').textContent=error.message;}
    finally{button.disabled=false;}
  });
  $('refreshProfile').addEventListener('click',async()=>{
    const saved=sessionStorage.getItem('jipjip_session');
    if(!saved){message(lang==='km'?'សូមចូលគណនីជាមុន។':'Please log in first.');return;}
    try{const session=JSON.parse(saved);const data=await api('/api/me',{headers:{Authorization:'Bearer '+session.access_token}});$('userEmail').textContent=data.user.email||'';$('userId').textContent='User ID: '+data.user.id;await loadProfile();$('helloTitle').textContent=(data.profile?.full_name||data.user.email||'JiPJiP')+'!';}
    catch(error){$('userEmail').textContent=error.message;}
  });

  const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  function friendLabel(profile){return profile.username?'@'+profile.username:(profile.full_name||'JiPJiP User');}
  function friendCard(profile,actions=''){
    return '<div class="friend-item"><div class="friend-info"><strong>'+escapeHtml(friendLabel(profile))+'</strong><small>'+escapeHtml(profile.full_name||'')+(profile.province?' · '+escapeHtml(profile.province):'')+'</small><small>'+escapeHtml(profile.id)+'</small></div><div class="friend-actions">'+actions+'</div></div>';
  }

  let selectedLocation=null,locationMap=null,locationMarker=null,locationSharesLayer=null;
  let locationFriendsCache=[],locationProvider='none',locationShareMarkers=[],activeLocationShares=[];
  let googleMapsLoader=null,cesiumViewer=null,cesiumTileset=null,cesiumLoading=null,cesiumScriptLoading=null,activeMapView="2d";
  function loadGoogleMaps(){
    if(window.google?.maps)return Promise.resolve();
    if(googleMapsLoader)return googleMapsLoader;
    googleMapsLoader=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(cfg.GOOGLE_MAPS_API_KEY)+'&v=weekly';
      script.async=true;script.defer=true;
      script.onload=()=>window.google?.maps?resolve():reject(new Error('Google Maps មិនអាចផ្ទុកបានទេ។'));
      script.onerror=()=>reject(new Error('មិនអាចភ្ជាប់ Google Maps បានទេ។'));
      document.head.appendChild(script);
    });
    return googleMapsLoader;
  }
  async function initLocationMap(){
    if(locationMap)return locationMap;
    const status=$('mapProviderStatus');
    if(cfg.GOOGLE_MAPS_API_KEY){
      try{
        await loadGoogleMaps();
        locationProvider='google';
        locationMap=new google.maps.Map($('locationMap'),{
          center:{lat:12.5657,lng:104.9910},zoom:6,
          mapTypeId:google.maps.MapTypeId.HYBRID,
          mapTypeControl:false,streetViewControl:false,fullscreenControl:true
        });
        status.textContent='បានភ្ជាប់ Google Maps។ អ្នកអាចប្ដូរ Map / Satellite / Hybrid បាន។';
        renderLocationMarkers();
        return locationMap;
      }catch(error){
        status.textContent=error.message+' កំពុងប្រើផែនទី OpenStreetMap ជំនួសសិន។';
      }
    }else{
      status.textContent='កំពុងប្រើ OpenStreetMap 2D។ សម្រាប់ 3D Earth សូមជ្រើសរើសប៊ូតុង 3D Earth View។';
      $('mapTypeControl').classList.add('hidden');
      $('mapTypeSelect').value='roadmap';
    }
    if(window.L){
      locationProvider='osm';
      locationMap=L.map('locationMap').setView([12.5657,104.9910],6);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(locationMap);
      locationSharesLayer=L.layerGroup().addTo(locationMap);
      renderLocationMarkers();
    }
    return locationMap;
  }
  function loadCesiumJS(){
    if(window.Cesium)return Promise.resolve();
    if(cesiumScriptLoading)return cesiumScriptLoading;
    window.CESIUM_BASE_URL='https://cesium.com/downloads/cesiumjs/releases/1.127/Build/Cesium/';
    cesiumScriptLoading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=window.CESIUM_BASE_URL+'Cesium.js';script.async=true;
      script.onload=()=>window.Cesium?resolve():reject(new Error('CesiumJS មិនអាចចាប់ផ្តើមបានទេ។'));
      script.onerror=()=>reject(new Error('មិនអាចទាញយក CesiumJS បានទេ។'));
      document.head.appendChild(script);
    }).catch(error=>{cesiumScriptLoading=null;throw error;});
    return cesiumScriptLoading;
  }
  let cesiumStage='not started';
  async function init3DMap(){
    if(cesiumViewer)return cesiumViewer;
    if(cesiumLoading)return cesiumLoading;
    if(!cfg.CESIUM_ION_TOKEN)throw new Error('មិនទាន់បានកំណត់ Cesium ion token ក្នុង GitHub Actions Secret ទេ។');
    cesiumStage='loading CesiumJS library';
    await loadCesiumJS();
    Cesium.Ion.defaultAccessToken=cfg.CESIUM_ION_TOKEN;
    cesiumLoading=(async()=>{
      cesiumStage='creating 3D globe';
      const viewer=new Cesium.Viewer('locationMap3D',{
        terrain:Cesium.Terrain.fromWorldTerrain(),
        baseLayer:false,baseLayerPicker:false,geocoder:false,
        homeButton:false,sceneModePicker:false,navigationHelpButton:false,
        animation:false,timeline:false,fullscreenButton:true,
        infoBox:false,selectionIndicator:false,requestRenderMode:true,
        scene3DOnly:true
      });
      viewer.scene.screenSpaceCameraController.enableCollisionDetection=true;
      let imageryLoaded=false;
      cesiumStage='loading satellite imagery';
      try{
        const imagery=await Cesium.createWorldImageryAsync({
          style:Cesium.IonWorldImageryStyle.AERIAL_WITH_LABELS
        });
        viewer.imageryLayers.addImageryProvider(imagery);
        imageryLoaded=true;
      }catch(imageryError){
        console.warn('Cesium satellite imagery unavailable; keeping 3D globe active:',imageryError);
      }
      cesiumStage='loading 3D buildings';
      let buildings=null;
      try{
        buildings=await Cesium.createOsmBuildingsAsync();
        viewer.scene.primitives.add(buildings);
      }catch(buildingError){
        console.warn('Cesium OSM 3D buildings unavailable:',buildingError);
      }
      cesiumStage='positioning camera';
      viewer.camera.flyTo({
        destination:Cesium.Cartesian3.fromDegrees(104.9910,12.5657,180000),
        orientation:{heading:Cesium.Math.toRadians(0),pitch:Cesium.Math.toRadians(-55),roll:0},
        duration:1.5
      });
      cesiumViewer=viewer;cesiumTileset=buildings;
      render3DLocationMarkers();
      cesiumStage='ready';
      viewer.__jipjipImageryLoaded=imageryLoaded;
      return viewer;
    })().catch(error=>{cesiumLoading=null;throw error;});
    return cesiumLoading;
  }
  function render3DLocationMarkers(){
    if(!cesiumViewer)return;
    cesiumViewer.entities.removeAll();
    const addPoint=(lat,lng,label,color)=>{
      cesiumViewer.entities.add({
        position:Cesium.Cartesian3.fromDegrees(Number(lng),Number(lat),30),
        point:{pixelSize:12,color,outlineColor:Cesium.Color.WHITE,outlineWidth:2,heightReference:Cesium.HeightReference.CLAMP_TO_GROUND},
        label:{text:label,font:'14px sans-serif',fillColor:Cesium.Color.WHITE,outlineColor:Cesium.Color.BLACK,outlineWidth:3,style:Cesium.LabelStyle.FILL_AND_OUTLINE,verticalOrigin:Cesium.VerticalOrigin.BOTTOM,pixelOffset:new Cesium.Cartesian2(0,-14),disableDepthTestDistance:Number.POSITIVE_INFINITY}
      });
    };
    if(selectedLocation)addPoint(selectedLocation.latitude,selectedLocation.longitude,'ទីតាំងដែលអ្នកបានជ្រើស',Cesium.Color.DODGERBLUE);
    activeLocationShares.forEach(x=>addPoint(x.latitude,x.longitude,x.mine?'ទីតាំងរបស់អ្នក':(x.owner?.username?'@'+x.owner.username:(x.owner?.full_name||'មិត្តភក្តិ')),Cesium.Color.LIME));
  }
  function setMapView(view){
    activeMapView=view;
    const is3D=view==='3d';
    $('locationMap').classList.toggle('hidden',is3D);
    $('locationMap3D').classList.toggle('hidden',!is3D);
    $('mapTypeControl').classList.toggle('hidden',is3D);
    $('show2DMap').classList.toggle('active',!is3D);
    $('show3DMap').classList.toggle('active',is3D);
    $('show2DMap').setAttribute('aria-pressed',String(!is3D));
    $('show3DMap').setAttribute('aria-pressed',String(is3D));
  }
  $('show2DMap').addEventListener('click',()=>{
    setMapView('2d');
    $('mapProviderStatus').textContent='កំពុងបង្ហាញផែនទី 2D។';
    initLocationMap().then(map=>{if(locationProvider==='osm')map?.invalidateSize();else if(locationProvider==='google'&&map)google.maps.event.trigger(map,'resize');renderLocationMarkers();}).catch(error=>$('mapProviderStatus').textContent=error.message);
  });
  $('show3DMap').addEventListener('click',async()=>{
    setMapView('3d');
    $('mapProviderStatus').textContent='កំពុងផ្ទុក Cesium 3D Earth, satellite imagery និង OSM Buildings...';
    try{
      const viewer=await init3DMap();
      window.setTimeout(()=>viewer.resize(),150);
      render3DLocationMarkers();
      $('mapProviderStatus').textContent='បានបើក 3D Earth View។ អូសដើម្បីបង្វិល និងប្រើម្រាមដៃពីរដើម្បី Zoom។';
    }catch(error){
      console.error('JiPJiP Cesium 3D initialization failed:',error);
      setMapView('2d');
      const detail=error?.message||String(error??'Unknown error');
      const kind=error?.name?error.name+': ':'';
      $('mapProviderStatus').textContent='3D Earth បរាជ័យនៅជំហាន '+cesiumStage+' — '+kind+detail+'។ កំពុងបង្ហាញ 2D Map ជំនួស។';
    }
  });
  function renderLocationMarkers(){
    if(!locationMap)return;
    if(locationProvider==='google'){
      if(locationMarker)locationMarker.setMap(null);
      locationShareMarkers.forEach(marker=>marker.setMap(null));locationShareMarkers=[];
      if(selectedLocation){
        locationMarker=new google.maps.Marker({position:{lat:selectedLocation.latitude,lng:selectedLocation.longitude},map:locationMap,title:'ទីតាំងដែលអ្នកបានជ្រើស'});
      }
      activeLocationShares.forEach(x=>{
        const marker=new google.maps.Marker({position:{lat:Number(x.latitude),lng:Number(x.longitude)},map:locationMap,title:x.mine?'ទីតាំងរបស់អ្នក':(x.owner?.username?'@'+x.owner.username:(x.owner?.full_name||'មិត្តភក្តិ'))});
        const info=new google.maps.InfoWindow({content:escapeHtml(marker.getTitle())});
        marker.addListener('click',()=>info.open({anchor:marker,map:locationMap}));
        locationShareMarkers.push(marker);
      });
    }else if(locationProvider==='osm'&&locationSharesLayer){
      locationSharesLayer.clearLayers();
      activeLocationShares.forEach(x=>L.marker([x.latitude,x.longitude]).addTo(locationSharesLayer).bindPopup(escapeHtml(x.mine?'ទីតាំងរបស់អ្នក':(x.owner?.username?'@'+x.owner.username:(x.owner?.full_name||'មិត្តភក្តិ')))));
      if(selectedLocation){
        if(locationMarker)locationMarker.remove();
        locationMarker=L.marker([selectedLocation.latitude,selectedLocation.longitude]).addTo(locationMap).bindPopup('ទីតាំងដែលអ្នកបានជ្រើស');
      }
      if(activeLocationShares.length)locationMap.fitBounds(locationSharesLayer.getBounds().pad(0.18));
    }
  }
  async function loadLocationFriends(){
    const box=$('locationFriends');if(!box||!currentUser)return;
    try{
      const data=await api('/api/friends');locationFriendsCache=(data.friends||[]).map(x=>x.profile).filter(Boolean);
      box.innerHTML=locationFriendsCache.map(p=>'<label class="location-friend"><input type="checkbox" value="'+escapeHtml(p.id)+'"><span>'+escapeHtml(friendLabel(p))+'</span></label>').join('')||'<p class="muted tiny">អ្នកមិនទាន់មានមិត្តភក្តិទេ។</p>';
    }catch(error){box.textContent=error.message;}
  }
  async function loadLocationShares(){
    if(!currentUser)return;
    const box=$('locationShares');if(!box)return;
    try{
      const data=await api('/api/location-shares');const shares=data.shares||[];
      box.innerHTML=shares.map(x=>{
        const who=x.mine?'ទីតាំងរបស់អ្នក':(x.owner?.username?'@'+x.owner.username:(x.owner?.full_name||'មិត្តភក្តិ'));
        const expiry=new Date(x.expires_at).toLocaleString();
        const mapUrl='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(x.latitude+','+x.longitude);
        return '<article class="location-share-item"><div><strong>'+escapeHtml(who)+'</strong><small>'+escapeHtml(x.label||'ទីតាំង')+' · ផុតកំណត់ '+escapeHtml(expiry)+'</small></div><div class="location-share-actions"><a href="'+mapUrl+'" target="_blank" rel="noopener">មើលផែនទី</a>'+(x.mine?'<button class="secondary" data-revoke-location="'+escapeHtml(x.id)+'">បញ្ឈប់</button>':'')+'</div></article>';
      }).join('')||'<p class="muted tiny">មិនមានទីតាំងសកម្មទេ។</p>';
      activeLocationShares=shares;
      if(locationMap)renderLocationMarkers();
      if(cesiumViewer)render3DLocationMarkers();
    }catch(error){box.innerHTML='<p class="muted tiny">'+escapeHtml(error.message)+'</p>';}
  }
  $('getMyLocation').addEventListener('click',()=>{
    const status=$('locationStatus');
    if(!navigator.geolocation){status.textContent='ឧបករណ៍នេះមិនគាំទ្រទីតាំងទេ។';return;}
    status.textContent='កំពុងស្នើសុំទីតាំង...';
    navigator.geolocation.getCurrentPosition(position=>{
      selectedLocation={latitude:position.coords.latitude,longitude:position.coords.longitude};
      status.textContent='បានជ្រើសរើសទីតាំង។ អ្នកអាចជ្រើសមិត្ត និងចែករំលែកបាន។';
      $('shareMyLocation').disabled=false;
      initLocationMap().then(map=>{
        if(!map)return;
        if(locationProvider==='google')map.setCenter({lat:selectedLocation.latitude,lng:selectedLocation.longitude});
        map.setZoom(15);renderLocationMarkers();
        if(cesiumViewer){cesiumViewer.camera.flyTo({destination:Cesium.Cartesian3.fromDegrees(selectedLocation.longitude,selectedLocation.latitude,1800),duration:1.2});render3DLocationMarkers();}
      });
    },error=>{status.textContent=error.code===1?'អ្នកមិនបានអនុញ្ញាតសិទ្ធិទីតាំងទេ។':'មិនអាចទទួលទីតាំងបានទេ។';},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  });
  $('shareMyLocation').addEventListener('click',async()=>{
    if(!selectedLocation)return;
    const recipientIds=[...$('locationFriends').querySelectorAll('input[type="checkbox"]:checked')].map(x=>x.value);
    if(!recipientIds.length){$('locationStatus').textContent='សូមជ្រើសរើសមិត្តយ៉ាងតិចម្នាក់។';return;}
    const button=$('shareMyLocation');button.disabled=true;
    try{
      await api('/api/location-shares',{method:'POST',body:JSON.stringify({latitude:selectedLocation.latitude,longitude:selectedLocation.longitude,label:$('locationLabel').value.trim(),expiresInMinutes:Number($('locationExpiry').value),recipientIds})});
      $('locationStatus').textContent='បានចែករំលែកទីតាំងដោយជោគជ័យ។';await loadLocationShares();
    }catch(error){$('locationStatus').textContent=error.message;}
    finally{button.disabled=false;}
  });
  $('reloadLocations').addEventListener('click',loadLocationShares);
  $('locationShares').addEventListener('click',async e=>{
    const button=e.target.closest('[data-revoke-location]');if(!button)return;
    if(!window.confirm('តើអ្នកចង់បញ្ឈប់ការចែករំលែកទីតាំងនេះមែនទេ?'))return;
    button.disabled=true;
    try{await api('/api/location-shares/'+encodeURIComponent(button.dataset.revokeLocation)+'/revoke',{method:'POST'});await loadLocationShares();$('locationStatus').textContent='បានបញ្ឈប់ការចែករំលែកហើយ។';}
    catch(error){$('locationStatus').textContent=error.message;button.disabled=false;}
  });
  $('mapTypeSelect').addEventListener('change',e=>{
    const type=e.target.value;
    if(locationProvider!=='google'||!locationMap){
      $('mapProviderStatus').textContent='ប្រភេទផែនទី Satellite/Hybrid របស់ Google មិនបានបើកទេ។ សូមប្រើ 3D Earth View សម្រាប់ទិដ្ឋភាព 3D។';
      e.target.value='roadmap';return;
    }
    const types={roadmap:google.maps.MapTypeId.ROADMAP,satellite:google.maps.MapTypeId.SATELLITE,hybrid:google.maps.MapTypeId.HYBRID};
    locationMap.setMapTypeId(types[type]||google.maps.MapTypeId.HYBRID);
  });
  $('openMapFeature').addEventListener('click',()=>{
    $('mapPanel').scrollIntoView({behavior:'smooth',block:'start'});
    setMapView('2d');
    initLocationMap().then(map=>{
      if(!map)return;
      window.setTimeout(()=>{
        if(locationProvider==='osm')map.invalidateSize();
        else if(locationProvider==='google')google.maps.event.trigger(map,'resize');
        renderLocationMarkers();
      },250);
    });
  });
  async function loadFriends(){
    if(!currentUser)return;
    const requestsBox=$('friendRequestsList'),friendsBox=$('friendsList');
    if(!requestsBox||!friendsBox)return;
    requestsBox.innerHTML='<p class="muted tiny">កំពុងផ្ទុក...</p>';friendsBox.innerHTML='<p class="muted tiny">កំពុងផ្ទុក...</p>';
    try{
      const [requestsData,friendsData]=await Promise.all([api('/api/friends/requests'),api('/api/friends')]);
      locationFriendsCache=(friendsData.friends||[]).map(x=>x.profile).filter(Boolean);
      $('locationFriends').innerHTML=locationFriendsCache.map(p=>'<label class="location-friend"><input type="checkbox" value="'+escapeHtml(p.id)+'"><span>'+escapeHtml(friendLabel(p))+'</span></label>').join('')||'<p class="muted tiny">អ្នកមិនទាន់មានមិត្តភក្តិទេ។</p>';
      const incoming=(requestsData.requests||[]).filter(x=>x.direction==='incoming');
      const outgoing=(requestsData.requests||[]).filter(x=>x.direction==='outgoing');
      requestsBox.innerHTML=[...incoming.map(x=>friendCard(x.profile,'<button class="accept" data-friend-action="accept" data-request-id="'+escapeHtml(x.id)+'">ទទួល</button><button data-friend-action="reject" data-request-id="'+escapeHtml(x.id)+'">បដិសេធ</button>')), ...outgoing.map(x=>friendCard(x.profile,'<span class="tiny muted">បានផ្ញើសំណើ</span>'))].join('')||'<p class="muted tiny">មិនទាន់មានសំណើមិត្តភាពទេ។</p>';
      friendsBox.innerHTML=(friendsData.friends||[]).map(x=>friendCard(x.profile,'<button data-start-chat="'+escapeHtml(x.profile.id)+'">Chat</button><button data-remove-friend="'+escapeHtml(x.profile.id)+'">លុបមិត្ត</button><button data-block-user="'+escapeHtml(x.profile.id)+'">ប្លុក</button><button data-report-user="'+escapeHtml(x.profile.id)+'">រាយការណ៍</button>')).join('')||'<p class="muted tiny">មិនទាន់មានមិត្តភក្តិទេ។</p>';
    }catch(error){requestsBox.innerHTML='<p class="muted tiny">មិនអាចផ្ទុកសំណើបាន៖ '+escapeHtml(error.message)+'</p>';friendsBox.innerHTML='<p class="muted tiny">មិនអាចផ្ទុកមិត្តភក្តិបាន។</p>';}
  }

  function chatPeerLabel(chat){const p=chat.others?.[0];return chat.title|| (p?.username?'@'+p.username:(p?.full_name||'Chat'));}
  async function loadChats(){
    if(!currentUser)return;
    const box=$('chatList');if(!box)return;box.innerHTML='<p class="muted tiny">កំពុងផ្ទុក...</p>';
    try{
      const data=await api('/api/chats');
      box.innerHTML=(data.chats||[]).map(c=>'<button class="chat-list-item" data-open-chat="'+escapeHtml(c.id)+'"><strong>'+escapeHtml(chatPeerLabel(c))+'</strong><small>'+(c.lastMessage?escapeHtml(c.lastMessage.body||'សារ'): 'មិនទាន់មានសារ')+'</small></button>').join('')||'<p class="muted tiny">មិនទាន់មានការសន្ទនាទេ។ ចុច Chat នៅលើមិត្តភក្តិ ដើម្បីចាប់ផ្ដើម។</p>';
    }catch(error){box.innerHTML='<p class="muted tiny">'+escapeHtml(error.message)+'</p>';}
  }
  async function openChatWithFriend(friendId){
    $('chatMessageStatus').textContent='កំពុងបើក Chat...';
    try{
      const data=await api('/api/chats/direct',{method:'POST',body:JSON.stringify({friendId})});
      currentChatId=data.conversationId;
      $('chatPanel').classList.remove('hidden');
      $('chatMessageInput').disabled=false;$('chatMessageForm').querySelector('button').disabled=false;setMediaEnabled(true);
      await loadChats();
      const chatsNow=await api('/api/chats');const activeChat=(chatsNow.chats||[]).find(c=>c.id===currentChatId);$('chatTitle').textContent=activeChat?chatPeerLabel(activeChat):'Chat';
      await loadChatMessages();
      $('chatPanel').scrollIntoView({behavior:'smooth',block:'start'});
      $('chatMessageStatus').textContent='';
    }catch(error){$('friendsMessage').textContent=error.message;$('chatMessageStatus').textContent=error.message;}
  }
  async function loadChatMessages(){
    if(!currentChatId)return;
    const box=$('chatMessages');box.innerHTML='<p class="muted tiny">កំពុងផ្ទុកសារ...</p>';
    try{
      const data=await api('/api/chats/'+encodeURIComponent(currentChatId)+'/messages');
      box.innerHTML=(data.messages||[]).map(m=>{let content=m.kind==='image'&&m.mediaUrl?'<a href="'+escapeHtml(m.mediaUrl)+'" target="_blank" rel="noopener"><img class="chat-media-image" src="'+escapeHtml(m.mediaUrl)+'" alt="រូបភាពដែលបានផ្ញើ" loading="lazy"></a>':m.kind==='audio'&&m.mediaUrl?'<audio controls preload="none" src="'+escapeHtml(m.mediaUrl)+'"></audio>':'<p>'+escapeHtml(m.body||'')+'</p>';return '<article class="chat-bubble '+(m.sender_id===currentUser.id?'mine':'')+'">'+content+'<small>'+escapeHtml(new Date(m.created_at).toLocaleString())+'</small></article>';}).join('')||'<p class="muted tiny">មិនទាន់មានសារទេ។</p>';
      box.scrollTop=box.scrollHeight;
    }catch(error){box.innerHTML='<p class="muted tiny">'+escapeHtml(error.message)+'</p>';}
  }
  $('chatList').addEventListener('click',async e=>{
    const btn=e.target.closest('[data-open-chat]');if(!btn)return;
    currentChatId=btn.dataset.openChat;$('chatMessageInput').disabled=false;$('chatMessageForm').querySelector('button').disabled=false;setMediaEnabled(true);
    const data=await api('/api/chats');
    const chat=(data.chats||[]).find(c=>c.id===currentChatId);
    $('chatTitle').textContent=chat?chatPeerLabel(chat):'Chat';
    await loadChatMessages();
  });
  $('chatMessageForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!currentChatId)return;
    const input=$('chatMessageInput'),button=e.submitter||$('chatMessageForm').querySelector('button');
    const body=input.value.trim();if(!body)return;button.disabled=true;
    try{await api('/api/chats/'+encodeURIComponent(currentChatId)+'/messages',{method:'POST',body:JSON.stringify({body})});input.value='';await loadChatMessages();await loadChats();$('chatMessageStatus').textContent='បានផ្ញើសារហើយ។';}
    catch(error){$('chatMessageStatus').textContent=error.message;}
    finally{button.disabled=false;}
  });
  function setMediaEnabled(enabled){$('chooseChatImage').disabled=!enabled;$('recordChatAudio').disabled=!enabled;}
  async function uploadChatMedia(file,kind,durationSeconds){
    const max=kind==='image'?5*1024*1024:8*1024*1024;
    if(file.size>max){$('chatMediaStatus').textContent='ឯកសារធំពេក។';return;}
    $('chatMediaStatus').textContent='កំពុងផ្ញើ...';
    try{
      const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('មិនអាចអានឯកសារបាន'));reader.readAsDataURL(file);});
      const base64=String(dataUrl).split(',')[1]||'';
      await api('/api/chats/'+encodeURIComponent(currentChatId)+'/media',{method:'POST',body:JSON.stringify({kind,mimeType:file.type.split(';')[0],dataBase64:base64,durationSeconds})});
      await loadChatMessages();await loadChats();$('chatMediaStatus').textContent='បានផ្ញើរួចរាល់។';
    }catch(error){$('chatMediaStatus').textContent=error.message||'ផ្ញើមិនបានទេ។';}
  }
  $('chooseChatImage').addEventListener('click',()=>{if(currentChatId)$('chatImageInput').click();});
  $('chatImageInput').addEventListener('change',async e=>{const file=e.target.files?.[0];if(file&&currentChatId)await uploadChatMedia(file,'image');e.target.value='';});
  let audioRecorder=null,audioChunks=[],audioStartedAt=0;
  $('recordChatAudio').addEventListener('click',async()=>{
    const button=$('recordChatAudio');
    if(audioRecorder&&audioRecorder.state==='recording'){audioRecorder.stop();button.textContent='🎙️ ថតសំឡេង';return;}
    if(!currentChatId||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){$('chatMediaStatus').textContent='ឧបករណ៍នេះមិនគាំទ្រការថតសំឡេងទេ។';return;}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const candidates=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'];
      const mimeType=candidates.find(t=>MediaRecorder.isTypeSupported(t));
      audioRecorder=mimeType?new MediaRecorder(stream,{mimeType}):new MediaRecorder(stream);audioChunks=[];audioStartedAt=Date.now();
      audioRecorder.ondataavailable=e=>{if(e.data.size)audioChunks.push(e.data);};
      audioRecorder.onstop=async()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(audioChunks,{type:audioRecorder.mimeType||'audio/mp4'});const ext=blob.type.includes('webm')?'webm':blob.type.includes('ogg')?'ogg':'m4a';const file=new File([blob],'voice-message.'+ext,{type:blob.type||'audio/mp4'});await uploadChatMedia(file,'audio',Math.min(3600,Math.round((Date.now()-audioStartedAt)/1000)));};
      audioRecorder.start();button.textContent='⏹️ បញ្ឈប់ការថត';$('chatMediaStatus').textContent='កំពុងថត... ចុចបញ្ឈប់ពេលរួចរាល់។';
    }catch(error){$('chatMediaStatus').textContent='មិនអាចប្រើមីក្រូហ្វូនបានទេ។ សូមពិនិត្យសិទ្ធិ Microphone។';}
  });
  $('reloadChats').addEventListener('click',loadChats);
  $('openChatFeature').addEventListener('click',()=>{
    $('chatPanel').classList.remove('hidden');loadChats();$('chatPanel').scrollIntoView({behavior:'smooth',block:'start'});
  });
  $('friendsList').addEventListener('click',e=>{
    const btn=e.target.closest('[data-start-chat]');if(btn){e.preventDefault();openChatWithFriend(btn.dataset.startChat);}
  });

  $('friendSearchForm').addEventListener('submit',async e=>{
    e.preventDefault();const q=$('friendSearchInput').value.trim();const box=$('friendSearchResults');
    box.innerHTML='<p class="muted tiny">កំពុងស្វែងរក...</p>';
    try{
      const data=await api('/api/friends/search?q='+encodeURIComponent(q));
      box.innerHTML=(data.users||[]).map(profile=>friendCard(profile,'<button data-add-friend="'+escapeHtml(profile.id)+'">បន្ថែមមិត្ត</button><button data-block-user="'+escapeHtml(profile.id)+'">ប្លុក</button><button data-report-user="'+escapeHtml(profile.id)+'">រាយការណ៍</button>')).join('')||'<p class="muted tiny">រកមិនឃើញអ្នកប្រើប្រាស់ទេ។</p>';
      $('friendsMessage').textContent='រកឃើញ '+(data.users||[]).length+' នាក់។';
    }catch(error){box.innerHTML='<p class="muted tiny">'+escapeHtml(error.message)+'</p>';}
  });
  $('friendSearchResults').addEventListener('click',async e=>{
    const btn=e.target.closest('[data-add-friend]');if(!btn)return;btn.disabled=true;
    try{await api('/api/friends/requests',{method:'POST',body:JSON.stringify({receiverId:btn.dataset.addFriend})});$('friendsMessage').textContent='បានផ្ញើសំណើមិត្តភាពហើយ។';btn.textContent='បានផ្ញើ';await loadFriends();}
    catch(error){$('friendsMessage').textContent=error.message;btn.disabled=false;}
  });

  async function handleFriendModeration(e){
    const remove=e.target.closest('[data-remove-friend]');
    const block=e.target.closest('[data-block-user]');
    const report=e.target.closest('[data-report-user]');
    const btn=remove||block||report;if(!btn)return;
    const userId=remove?remove.dataset.removeFriend:(block?block.dataset.blockUser:report.dataset.reportUser);
    const action=remove?'remove':(block?'block':'report');
    if(action==='report'){
      const description=window.prompt('សូមពិពណ៌នាមូលហេតុរាយការណ៍ (កុំបញ្ចូលព័ត៌មានសម្ងាត់)។');
      if(description===null)return;
      if(!description.trim()){ $('friendsMessage').textContent='សូមបញ្ចូលមូលហេតុរាយការណ៍។'; return; }
      btn.disabled=true;
      try{
        await api('/api/reports',{method:'POST',body:JSON.stringify({reportedUserId:userId,category:'other',description:description.trim()})});
        $('friendsMessage').textContent='បានផ្ញើរបាយការណ៍ទៅកាន់ក្រុមការងារ JiPJiP ហើយ។';
      }catch(error){$('friendsMessage').textContent=error.message;btn.disabled=false;}
      return;
    }
    if(!window.confirm(action==='remove'?'តើអ្នកចង់លុបមិត្តនេះមែនទេ?':'តើអ្នកចង់ប្លុកអ្នកប្រើប្រាស់នេះមែនទេ?'))return;
    btn.disabled=true;
    try{
      if(action==='remove')await api('/api/friends/'+encodeURIComponent(userId),{method:'DELETE'});
      else await api('/api/friends/blocks',{method:'POST',body:JSON.stringify({blockedId:userId})});
      $('friendsMessage').textContent=action==='remove'?'បានលុបមិត្តចេញហើយ។':'បានប្លុកអ្នកប្រើប្រាស់ហើយ។';
      await loadFriends();
      if(action==='block'&&$('friendSearchForm'))$('friendSearchForm').requestSubmit();
    }catch(error){$('friendsMessage').textContent=error.message;btn.disabled=false;}
  }
  $('friendsList').addEventListener('click',handleFriendModeration);
  $('friendSearchResults').addEventListener('click',handleFriendModeration);
  $('friendRequestsList').addEventListener('click',async e=>{
    const btn=e.target.closest('[data-friend-action]');if(!btn)return;btn.disabled=true;
    try{await api('/api/friends/requests/'+encodeURIComponent(btn.dataset.requestId),{method:'PATCH',body:JSON.stringify({action:btn.dataset.friendAction})});$('friendsMessage').textContent=btn.dataset.friendAction==='accept'?'បានទទួលសំណើមិត្តភាពហើយ។':'បានបដិសេធសំណើហើយ។';await loadFriends();}
    catch(error){$('friendsMessage').textContent=error.message;btn.disabled=false;}
  });
  $('reloadFriends').addEventListener('click',loadFriends);
  $('openFriendsFeature').addEventListener('click',()=>{
    $('friendsPanel').scrollIntoView({behavior:'smooth',block:'start'});
    window.setTimeout(()=>$('friendSearchInput').focus({preventScroll:true}),350);
  });


  // Delegated click fallback keeps Chat controls responsive after cached-page updates.
  document.addEventListener('click',e=>{
    const open=e.target.closest('#openChatFeature');
    if(open){e.preventDefault();$('chatPanel').classList.remove('hidden');loadChats();$('chatPanel').scrollIntoView({behavior:'smooth',block:'start'});return;}
    const start=e.target.closest('[data-start-chat]');
    if(start){e.preventDefault();openChatWithFriend(start.dataset.startChat);return;}
    const select=e.target.closest('[data-open-chat]');
    if(select){e.preventDefault();currentChatId=select.dataset.openChat;$('chatMessageInput').disabled=false;$('chatMessageForm').querySelector('button').disabled=false;setMediaEnabled(true);api('/api/chats').then(data=>{const c=(data.chats||[]).find(x=>x.id===currentChatId);$('chatTitle').textContent=c?chatPeerLabel(c):'Chat';return loadChatMessages();}).catch(err=>$('chatMessageStatus').textContent=err.message);return;}
    if(e.target.closest('#reloadChats')){loadChats();}
  });

  if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
  setLanguage('km');setMode('login');loadSession();
})();