// Telegram WebApp frontend for RouteX VPN with lifetime support
const tg = window.Telegram.WebApp;
tg.expand();

const API_BASE = (window.location.origin.includes("localhost") ? "http://localhost:8000" : "") + "/api";

function rub(n){return new Intl.NumberFormat('ru-RU').format(n)}

const state = {
  plans: [1,3,6,9,12],
  devices: [1,2,3,5],
  prices: { base: 199 },
  profile: null,
  hasActive:false,
  trialAvailable:false,
  lifetime:false,
  referralCode:null
};

async function call(path, opts={}){
  const initData = tg.initData || "";
  const headers = Object.assign({
    "Content-Type":"application/json",
    "X-Telegram-InitData": initData
  }, opts.headers||{});
  const res = await fetch(API_BASE + path, Object.assign({}, opts, {headers}));
  if(!res.ok){ throw new Error("HTTP "+res.status) }
  return await res.json();
}

function mount(html){ document.getElementById("content").innerHTML = html }

function planTile(months, pricePerDevice){
  return `
    <div class="rx-tile" data-plan="${months}">
      <h4>${months} мес.</h4>
      <div class="rx-price">${rub(pricePerDevice)} ₽/мес</div>
      ${months>1?`<div class="rx-muted">Оплата сразу за ${months} мес.</div>`:""}
    </div>
  `;
}

function selector(title, items, active, key){
  return `
    <div class="rx-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
        <h3 style="margin:0">${title}</h3>
        ${key==="devices"?'<span class="badge">по цене за устройство</span>':""}
      </div>
      <div class="selector" data-key="${key}">
        ${items.map(v => `<div class="opt ${v===active?'active':''}" data-val="${v}">${v}</div>`).join("")}
      </div>
    </div>
  `;
}

function priceBlock(devices, months, pricePerDevice){
  const total = devices * months * pricePerDevice;
  return `
    <div class="rx-card">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <div>
          <div class="rx-muted">Итого</div>
          <div class="rx-price">${rub(total)} ₽</div>
        </div>
        <button class="rx-btn primary" id="buyBtn">Оплатить</button>
      </div>
      <div class="rx-muted" style="margin-top:8px">* Ограничение по устройствам тарифное (расчёт), техническое ограничение можно включить позже</div>
    </div>
  `;
}

function profileView(p){
  const keys = (p.keys||[]).map(k => `<li><code>${k.link}</code></li>`).join("") || "<li class='rx-muted'>Пока пусто</li>";
  const txs = (p.transactions||[]).map(t => `<li>#${t.id} • ${t.status} • ${rub(t.amount)} ₽ • ${new Date(t.created_at).toLocaleString("ru-RU")}</li>`).join("") || "<li class='rx-muted'>Нет операций</li>";
  const badge = p.lifetime ? '<span class="badge">Бессрочно</span>'
               : (p.active?'<span class="badge">Активна до '+ new Date(p.expires_at).toLocaleDateString('ru-RU') +'</span>'
               : '<span class="badge warn">Нет активной подписки</span>');
  return `
  <div class="rx-card">
    <div style="display:flex;align-items:center;justify-content:space-between">
      <h3 style="margin:0">Мой профиль</h3>
      ${badge}
    </div>
    <div class="rx-row" style="margin-top:8px">
      <button class="rx-btn primary" id="getKey">Получить ключ</button>
      ${p.lifetime ? "" : '<button class="rx-btn muted" id="buyMore">Продлить</button>'}
    </div>
  </div>

  <div class="rx-card">
    <h3 style="margin:0 0 8px">Мои ключи</h3>
    <ul>${keys}</ul>
  </div>

  <div class="rx-card">
    <h3 style="margin:0 0 8px">Мои транзакции</h3>
    <ul>${txs}</ul>
  </div>

  <div class="rx-card">
    <h3 style="margin:0 0 8px">Реферальная программа</h3>
    <p class="rx-muted">За каждый оплаченный реферальный ключ — 1 неделя бесплатно.</p>
    <div class="rx-row">
      <input id="refLink" readonly class="rx-btn block" value="${p.referral_url}" />
      <button class="rx-btn primary" id="copyRef">Скопировать</button>
    </div>
  </div>
  `;
}

function purchaseView(pricePerDevice){
  const monthsActive = 1, devicesActive = 1;
  mount(`
    ${selector("Количество устройств", state.devices, devicesActive, "devices")}
    <div class="rx-card">
      <h3 style="margin:0 0 8px">Срок подписки</h3>
      <div class="rx-tiles" id="planTiles">
        ${state.plans.map(m => planTile(m, pricePerDevice)).join("")}
      </div>
    </div>
    ${priceBlock(devicesActive, monthsActive, pricePerDevice)}
    ${state.trialAvailable?`<div class="rx-card">
      <h3 style="margin:0 0 8px">Пробный период</h3>
      <p class="rx-muted">3 дня бесплатно для новых пользователей</p>
      <button class="rx-btn muted block" id="trialBtn">Активировать пробный период</button>
    </div>`:""}
  `);

  let devices = devicesActive;
  let months = monthsActive;

  document.querySelectorAll(".selector[data-key='devices'] .opt").forEach(el=>{
    el.addEventListener("click",()=>{
      document.querySelectorAll(".selector[data-key='devices'] .opt").forEach(x=>x.classList.remove("active"));
      el.classList.add("active");
      devices = Number(el.dataset.val);
      updateTotal();
    })
  });

  document.querySelectorAll(".rx-tile").forEach(el=>{
    el.addEventListener("click",()=>{
      document.querySelectorAll(".rx-tile").forEach(x=>x.style.outline="none");
      el.style.outline = "2px solid rgba(56,189,248,.6)";
      months = Number(el.dataset.plan);
      updateTotal();
    })
  });

  document.getElementById("buyBtn").addEventListener("click", async ()=>{
    const {checkout_url} = await call("/checkout/create", {method:"POST", body:JSON.stringify({months, devices})});
    tg.openLink(checkout_url);
  });

  const trial = document.getElementById("trialBtn");
  if(trial){
    trial.addEventListener("click", async ()=>{
      await call("/subscription/start_trial",{method:"POST"});
      await bootstrap();
    });
  }

  function updateTotal(){
    const total = devices * months * pricePerDevice;
    document.querySelector(".rx-price").innerText = rub(total) + " ₽";
  }
}

async function bootstrap(){
  try{
    const info = await call("/subscription/status");
    state.hasActive = info.active;
    state.trialAvailable = info.trial_available;
    state.referralCode = info.referral_code;
    state.prices.base = info.price_per_device_month_rub;
    state.lifetime = !!info.lifetime;

    if(info.active || info.lifetime){
      const p = await call("/profile");
      state.profile = p;
      mount(profileView(p));
      setTimeout(bindProfileActions, 0);
    }else{
      purchaseView(state.prices.base);
    }
  }catch(e){
    mount(`<div class="rx-card"><h3>Ошибка</h3><p class="rx-muted">${e.message||e}</p></div>`);
  }
}

function bindProfileActions(){
  const c = document.getElementById("content");
  const copy = c.querySelector("#copyRef");
  if(copy){
    copy.onclick = ()=>{
      const i = c.querySelector("#refLink");
      i.select();
      document.execCommand("copy");
      Telegram.WebApp.showPopup({title:"Скопировано", message:"Ссылка скопирована", buttons:[{type:"close"}]});
    };
  }
  const getKey = c.querySelector("#getKey");
  if(getKey){
    getKey.onclick = async ()=>{
      const res = await call("/keys/create_or_get",{method:"POST"});
      Telegram.WebApp.showPopup({title:"Ключ готов", message:res.link, buttons:[{type:"close"}]});
    };
  }
  const buyMore = c.querySelector("#buyMore");
  if(buyMore){
    buyMore.onclick = async ()=>{
      purchaseView(state.prices.base);
      window.scrollTo({top:0,behavior:"smooth"});
    };
  }
}

bootstrap();
