async function renderDetailPage() {
  const id = new URLSearchParams(location.search).get('id');
  const p = await getProductApi(id).catch(() => findProduct(id) || allProducts[0]);
  if (!p) return;

  document.getElementById('detail-breadcrumb-current').textContent = p.name;
  document.getElementById('detail-image').src = p.img;
  document.getElementById('detail-image').alt = p.name;
  document.getElementById('detail-title').textContent = p.name;
  document.getElementById('detail-brand').textContent = p.brand || 'Sản phẩm';
  document.getElementById('detail-price').textContent = money(p.price);
  document.getElementById('detail-old-price').textContent = money(p.oldPrice || getOldPrice(p.price));
  document.getElementById('detail-stock').textContent = Number(p.stock || 0) > 0 ? `Còn ${p.stock} sản phẩm` : 'Hết hàng';

  const detailRows = [
    ['Tên sản phẩm', p.name || ''],
    ['Thương hiệu', p.brand || 'Đang cập nhật'],
    ['Danh mục', p.categoryName || 'Đang cập nhật'],
    ['Quy cách', p.unit || 'Sản phẩm'],
    ['Giá bán', money(p.price)],
    ['Tồn kho', Number(p.stock || 0) > 0 ? `Còn ${p.stock} sản phẩm` : 'Hết hàng'],
    ['Mô tả chi tiết', p.desc || p.productInfo || 'Đang cập nhật mô tả sản phẩm.']
  ];
  document.getElementById('detail-desc-text').innerHTML = `<table class="detail-desc-table">${detailRows.map(([k,v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>`;

  const thumbs = document.getElementById('detail-thumbs');
  thumbs.innerHTML = `<img class="on" src="${p.img}" alt="${p.name}">`;
  thumbs.querySelector('img').onclick = () => { document.getElementById('detail-image').src = p.img; };

  const qtyInput = document.getElementById('qty-input');
  const normalizeQty = () => {
    let qty = String(qtyInput.value || '').replace(/\D/g, '');
    if (!qty) qty = '1';
    let n = Math.max(1, parseInt(qty, 10) || 1);
    if (n > Number(p.stock || 0)) {
      n = Number(p.stock || 0) || 1;
      showToast(`Tồn kho còn ${Number(p.stock || 0)}`, '#b91c1c');
    }
    qtyInput.value = String(n);
    return n;
  };

  qtyInput.addEventListener('input', () => {
    qtyInput.value = String(qtyInput.value || '').replace(/\D/g, '');
  });
  qtyInput.addEventListener('blur', normalizeQty);
  document.getElementById('detail-qty-minus').onclick = () => {
    qtyInput.value = String(Math.max(1, (parseInt(qtyInput.value || '1', 10) || 1) - 1));
  };
  document.getElementById('detail-qty-plus').onclick = () => {
    qtyInput.value = String((parseInt(qtyInput.value || '1', 10) || 1) + 1);
    normalizeQty();
  };

  const addBtn = document.getElementById('detail-add-btn');
  const buyBtn = document.getElementById('detail-buy-btn');
  if (Number(p.stock || 0) <= 0) {
    addBtn.disabled = true;
    addBtn.textContent = 'Hết hàng';
    buyBtn.classList.add('hidden');
  }
  addBtn.onclick = async () => { if (Number(p.stock || 0) <= 0) return; await addToCart(p.id, normalizeQty()); };
  buyBtn.onclick = async () => {
    if (Number(p.stock || 0) <= 0) return;
    const qty = normalizeQty();
    setBuyNowState({ id: p.id, qty, name: p.name, price: p.price, stock: p.stock, img: p.img, brand: p.brand, unit: p.unit, desc: p.desc, categoryId: p.categoryId, categoryName: p.categoryName });
    setSelectedCheckoutIds([String(p.id)]);
    location.href = '/checkout.html?buyNow=1&id=' + encodeURIComponent(p.id);
  };

  const products = await getProductsApi().catch(() => allProducts);
  const related = (products || [])
    .filter(x => String(x.id) !== String(p.id) && String(x.categoryId) === String(p.categoryId))
    .slice(0, 4);

  const wrap = document.getElementById('related-products');
  wrap.innerHTML = '';
  related.forEach(item => {
    const card = document.createElement('div');
    card.className = 'related-item';
    card.innerHTML = `<a href="/detail.html?id=${item.id}" style="color:inherit;text-decoration:none"><img src="${item.img}" alt="${item.name}"><div class="related-item-name">${item.name}</div><div class="related-item-price">${money(item.price)}<span class="related-item-old">${money(item.oldPrice || getOldPrice(item.price))}</span></div></a><div class="related-item-actions"><button type="button" class="related-btn related-btn-cart">Thêm vào giỏ</button></div>`;
    const cartBtn = card.querySelector('.related-btn-cart');
    if (Number(item.stock || 0) <= 0) {
      cartBtn.disabled = true;
    }
    cartBtn.addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      if (Number(item.stock || 0) <= 0) return;
      await addToCart(item.id, 1);
    });
    wrap.appendChild(card);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  if (page === 'detail') renderDetailPage();
});
