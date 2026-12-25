"""Exercise the server's own account console. Only synthetic session cookies enter this context."""
import asyncio
import base64
import json
import os
import sys
import traceback
from pathlib import Path
from playwright.async_api import async_playwright


async def inspect(page, button, prefix):
    if not os.environ.get('TRIAL_SHOTS'):
        return
    for width, theme in [(1120, 'light'), (360, 'dark')]:
        await page.set_viewport_size(dict(width=width, height=1080 if prefix == 'consent' else 800))
        await page.emulate_media(color_scheme=theme)
        if prefix == 'computer':
            await page.locator('#ncGo').scroll_into_view_if_needed()
            assert await button.evaluate('el => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + 10, r.y + 10) === el }')
        await button.scroll_into_view_if_needed()
        await button.evaluate('el => Promise.all(el.getAnimations().map(a => a.finished))')
        assert await button.evaluate('el => el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().left >= 0')
        with (Path(os.environ['TRIAL_SHOTS']) / f'{prefix}-{theme}.png').open('xb') as out:
            out.write(await page.screenshot())


async def choose_seats(page, first):
    await page.locator('#toCompare').click()
    seats = page.locator('.stepper:has(#seatPlus) span')
    assert await seats.inner_text() == '2'
    await page.locator('#seatPlus').click()
    assert await seats.inner_text() == '3'
    buy = page.locator('#switchTeam').filter(has_text='3 places')
    if first:
        await buy.click()
        await page.locator('#mCancel').click()
        await page.locator('#toCompare').click()
        assert await seats.inner_text() == '3'
    await buy.click()
    confirm = page.locator('#doPlan')
    dialog = page.locator('.dialog:has(#doPlan)')
    await dialog.filter(has_text='Business · 3 places').wait_for()
    text = ' '.join((await dialog.inner_text()).split())
    assert '30 $US / mois' in text and 'au mois' in text and 'USD' in text
    if first:
        await inspect(page, confirm, 'checkout')
    await confirm.click()
    await page.wait_for_url('https://checkout.stripe.test/pay/*')


async def restore_payment(page, workspace):
    # Reload the cleaned URL, then leave the team, reload elsewhere and come back.
    selector = page.locator('.teamsel:visible')
    banner = page.locator('#paymentPending')
    await page.reload(wait_until='domcontentloaded')
    await banner.wait_for(timeout=6000)
    assert 'paid=' not in page.url and not await page.locator('#toCompare').is_visible()
    assert not await page.locator('#toast').filter(has_text='Vérification du paiement').count()
    await selector.click()
    await page.locator('.tsopt[data-ctx="personal"]:visible').click()
    await selector.filter(has_text='Ada').wait_for()
    await banner.wait_for(state='hidden')
    await page.locator('#toCompare').wait_for()
    await page.reload(wait_until='domcontentloaded')
    await selector.filter(has_text='Ada').wait_for()
    assert not await banner.is_visible()
    await selector.click()
    await page.locator(f'.tsopt[data-team="{workspace}"]:visible').click()
    await selector.filter(has_text='Business trial').wait_for()
    await banner.wait_for()
    assert not await page.locator('#toCompare').is_visible()


async def checkout_team(page, returns, lock, late, workspace):
    await choose_seats(page, True)
    await page.set_viewport_size(dict(width=1120, height=800))
    await page.goto(returns[0])
    await page.get_by_text('Paiement annulé : rien', exact=False).first.wait_for()
    inactive = page.locator('#curName').filter(has_text="Aucune offre d'équipe")
    await inactive.wait_for()
    await choose_seats(page, False)
    if not late:
        # A browser policy may deny session storage. The server still decides activation.
        await page.add_init_script("""Object.defineProperty(window, 'sessionStorage', {
            get() { throw new DOMException('Storage disabled', 'SecurityError') }
        })""")
    await page.goto(returns[1])
    await page.locator('#toast').filter(has_text='Vérification du paiement').wait_for()
    assert not await page.get_by_text('Paiement reçu :', exact=False).count()
    await inactive.wait_for()
    assert 'paid=' not in page.url
    await page.locator('#toCompare').wait_for(state='hidden')
    reminder = "ws => Object.keys(sessionStorage).filter(k => k.startsWith('kybernos.paid.') && k.endsWith('.' + ws)).length"
    if late:
        assert await page.evaluate(reminder, workspace) == 1
    else:
        assert await page.evaluate("() => { try { void window.sessionStorage; return false } catch (e) { return e.name === 'SecurityError' } }")
    # Hold the webhook through one poll (automatic) or both (manual recovery).
    refresh = page.locator('#paymentRefresh')
    banner = page.locator('#paymentPending')
    billing = lambda r: r.url.endswith('/llm/billing')
    for poll in range(2 if late else 1):
        pending = await page.wait_for_event('response', predicate=billing, timeout=11000)
        assert pending.status == 200 and (await pending.json())['plan']['source'] != 'subscription'
        await inactive.wait_for()
        if not poll:
            assert not await banner.is_visible()
    if late:
        await refresh.wait_for()
        assert not await page.locator('#toCompare').is_visible()
        assert 'ne payez pas à nouveau' in await banner.inner_text()
        await restore_payment(page, workspace)
        await inspect(page, refresh, 'payment-pending')
        # A check while the webhook is still missing must remain retryable.
        async with page.expect_response(billing) as result:
            await refresh.click()
        assert (await (await result.value).json())['plan']['source'] != 'subscription'
        await page.locator('#paymentRefresh:enabled').wait_for()
        await inactive.wait_for()
    async with lock:
        print(json.dumps(dict(method='confirm-payment')), flush=True)
        assert json.loads(await asyncio.to_thread(sys.stdin.readline)) == 'confirmed'
    if late:
        async with page.expect_response(billing) as result:
            await refresh.click()
        assert (await (await result.value).json())['plan']['source'] == 'subscription'
    await page.locator('#curName').filter(has_text='Business').wait_for(timeout=15000)
    await banner.wait_for(state='hidden')
    await page.locator('#toCompare').wait_for()
    if late:
        assert await page.evaluate(reminder, workspace) == 0
    await page.set_viewport_size(dict(width=1120, height=800))
    if late:
        await page.reload(wait_until='domcontentloaded')
        await page.locator('#curName').filter(has_text='Business').wait_for()
        assert not await banner.is_visible()
    await page.locator('#nav-members').click()
    await page.locator('#seatTag').filter(has_text='1 / 3').wait_for()


async def create_computer(page, mode):
    await page.locator('#nav-computers').click()
    await page.locator('#flAdd').click()
    await page.locator('#flAddTeam').click()
    access, address = page.locator('#ncAccess'), page.locator('#ncHostname')
    assert await access.input_value() == 'all'
    await address.fill('bad--name')
    await page.locator('#ncGo').click()
    await page.locator('#ncErr').filter(has_text='tirets simples').wait_for()
    assert await address.input_value() == 'bad--name'
    await access.select_option('me')
    assert await address.count() == 0
    await access.select_option('all')
    assert await address.input_value() == ''
    await page.locator('#ncName').fill('Business')

    async def refused(label, message, cancel=False):
        await address.fill(label)
        await page.locator('#ncGo').click()
        if cancel:
            await page.locator('#reauth .btn.quiet').click()
            await page.locator('#reauth').wait_for(state='detached')
        await page.locator('#ncErr').filter(has_text=message).wait_for()
        assert await address.input_value() == label and await access.input_value() == 'all'
        assert await page.locator('#ncName').input_value() == 'Business'
        assert await page.locator('#ncGo').is_enabled()

    if mode == 'cancel':
        await refused('onboarding-team', "Rien n'a été modifié", cancel=True)
        await inspect(page, page.locator('#ncErr'), 'cancel-auth')
        # Restore desktop navigation after the mobile screenshot.
        await page.set_viewport_size(dict(width=1120, height=800))
        await page.reload(wait_until='domcontentloaded')
        await page.locator('#nav-computers').click()
        await page.locator('#flAdd').wait_for()
        assert not await page.locator('#cmpBody').filter(has_text='Business').count()
        return
    await address.fill('onboarding-team')
    await inspect(page, address, 'computer')
    await page.set_viewport_size(dict(width=1120, height=800))
    await refused('www', 'invalide ou réservée')
    await refused('held-team', 'adresse est prise')
    await inspect(page, page.locator('#ncErr'), 'conflict')
    # Correct only the address, without resetting the form or changing access.
    await address.fill('onboarding-team')
    await page.locator('#ncGo').click()
    await page.locator('#ncForm').wait_for(state='hidden')
    await page.locator('#cmpBody').filter(has_text='Business').wait_for()


async def create_team(page, name):
    selector = page.locator('.teamsel:visible')
    new = page.locator('.tsopt[role="menuitem"]:visible')
    field, submit = page.locator('#ntIn'), page.locator('#ntGo')
    await selector.click()
    await new.click()
    await field.fill('   ')
    await submit.click()
    await page.locator('#ntErr').wait_for()
    await field.fill('Discarded')
    await page.locator('#ntNo').click()
    await selector.click()
    await new.click()
    assert await field.input_value() == ''
    await field.fill('  ' + name + '  ')
    await inspect(page, submit, 'create')
    await submit.click()
    await page.set_viewport_size(dict(width=1120, height=800))
    await selector.filter(has_text=name).wait_for()
    await selector.click()
    await page.locator('.tsopt[data-ctx="team"][aria-checked="true"]:visible').filter(has_text=name).wait_for()
    assert await page.locator('.tsopt[data-ctx="personal"][aria-checked="false"]:visible').count() == 1


async def allow_computers(page):
    await page.locator('#pageTab-security').click()
    switch = page.locator('#cmpPolOn')
    save = page.locator('#cmpPolSave')
    await save.wait_for()
    assert not await switch.is_checked()
    await page.locator('#cmpPolOn + span').click()
    assert await switch.is_checked()
    await page.locator('#cmpPolWho').select_option('admins')
    async with page.expect_response(lambda r: r.request.method == 'GET' and r.url.endswith('/computers')) as refresh:
        await save.click()
    result = await (await refresh.value).json()
    assert result['policy']['enabled'] and result['policy']['who_creates'] == 'admins'
    assert not result['computers']
    await page.locator('#cmpPolStatus').filter(has_text='Les propriétaires et les admins').wait_for()
    assert await switch.is_checked() and await page.locator('#cmpPolWho').input_value() == 'admins'
    await inspect(page, save, 'consent')


async def remove_member(page, emails, lock):
    rows = page.locator('#memberBody tr')
    target = rows.filter(has_text=emails[0])
    await page.locator('#seatTag').filter(has_text='3 / 3').wait_for()
    await target.locator('[data-open]').click()
    remove = page.locator('#drBody [data-remove]')
    await remove.click()
    await page.locator('#mCancel').click()
    await page.locator('#doRm').wait_for(state='hidden')
    assert await target.count() == 1 and await rows.count() == 3
    async with lock:
        print('cancelled', flush=True)
        assert json.loads(await asyncio.to_thread(sys.stdin.readline)) == 'verified'
    await remove.click()
    confirm = page.locator('#doRm')
    await confirm.wait_for()
    await inspect(page, confirm, 'remove')
    await confirm.click()
    await page.locator('#seatTag').filter(has_text='2 / 3').wait_for()
    assert await target.count() == 0 and await rows.count() == 2
    assert await rows.filter(has_text=emails[1]).count() == 1


async def run(data):
    origin, emails = data['origin'], data['emails']
    lock = asyncio.Lock()
    returns = []

    async def route_request(route):
        req = route.request
        if data['checkout'] and req.is_navigation_request() and req.method == 'GET' and req.url.startswith('https://checkout.stripe.test/pay/'):
            async with lock:
                print(json.dumps(dict(method='provider', path=req.url)), flush=True)
                target = json.loads(await asyncio.to_thread(sys.stdin.readline))
                assert len(returns) < 2 and target == origin + f'/account?paid={len(returns)}#plan&ws=' + data['workspace']
                returns.append(target)
            return await route.fulfill(status=200, content_type='text/plain', body='Local payment simulator')
        if not req.url.startswith(origin + '/'):
            return await route.abort()
        headers = await req.all_headers()
        async with lock:
            print(json.dumps(dict(method=req.method, path=req.url[len(origin):], cookie=headers.get('cookie', ''),
                                  origin=headers.get('origin', ''), body=req.post_data)), flush=True)
            reply = json.loads(await asyncio.to_thread(sys.stdin.readline))
        reply['body'] = base64.b64decode(reply['body'])
        await route.fulfill(**reply)

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel='chrome', args=['--disable-background-networking', '--no-proxy-server'])
        try:
            ctx = await browser.new_context(service_workers='block', locale='fr-FR')
            await ctx.route('**/*', route_request)
            await ctx.route_web_socket('**/*', lambda ws: ws.close())
            for pair in data['cookie'].split('; '):
                name, value = pair.split('=', 1)
                await ctx.add_cookies([dict(name=name, value=value, url=origin, httpOnly=True)])
            page = await ctx.new_page()
            page.set_default_timeout(6000)
            response = await page.goto(origin + '/account?lang=fr&ws=' + data['workspace'] + '#plan')
            assert response.status == 200
            if data.get('create'):
                return await create_team(page, data['create'])
            if data['checkout']:
                return await checkout_team(page, returns, lock, data['late'], data['workspace'])
            if data['computer']:
                return await create_computer(page, data['computer'])
            await page.locator('#nav-members').click()
            await page.locator('#cMembers').filter(has_text='3' if data['remove'] else '1').wait_for(state='attached')
            await page.locator('#cInv').filter(has_text='0').wait_for(state='attached')
            if data['consent']:
                return await allow_computers(page)
            if data['remove']:
                return await remove_member(page, emails, lock)
            await page.locator('#openInvite').click()
            field, send = page.locator('#emails'), page.locator('#sendInvite')
            assert await send.is_disabled()
            await field.fill(', '.join(emails + ['extra@example.test']))
            assert await send.is_disabled() and await page.locator('#addSeats').is_visible()
            await field.fill(', '.join(emails))
            assert await send.is_enabled() and await page.locator('#invRole').input_value() == 'Member'
            await inspect(page, send, 'owner')
            await send.click()
            for email in emails:
                await page.locator('#invBody tr').filter(has_text=email).wait_for()
            assert await page.locator('#invBody tr').count() == 2
        finally:
            await browser.close()


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Assertions required')
    try:
        asyncio.run(run(json.loads(sys.stdin.readline())))
    except Exception as error:
        print('error', type(error).__name__, *(f.lineno for f in traceback.extract_tb(error.__traceback__) if f.filename == __file__), flush=True)
        sys.exit(1)
