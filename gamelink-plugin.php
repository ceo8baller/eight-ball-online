<?php
/**
 * 8Ballers Game Link (forum plugin)
 * One account for the game and the forum: a player who is logged in to the game is logged in here too.
 * Their forum account is made the first time they visit. Staff roles, display names and pictures follow the game.
 * Goes in the forum folder as inc/plugins/gamelink.php, with gamelink.php (the page) in the forum folder itself.
 * Then Admin CP > Configuration > Plugins > Install & Activate. "Deactivate" switches everything off again.
 */
if (!defined('IN_MYBB'))
{
	die('This file cannot be opened directly.');
}

// ---------- Settings you can change: forum group numbers (gid) ----------
define('GAMELINK_PLAYER', 2); // Registered
define('GAMELINK_MOD', 3);    // game moderator = Super Moderators
define('GAMELINK_ADMIN', 4);  // game admin = Administrators
define('GAMELINK_GAME', 'http://127.0.0.1:3000');

$plugins->add_hook('pre_output_page', 'gamelink_page', 5);
$plugins->add_hook('global_intermediate', 'gamelink_mcplink');
$plugins->add_hook('global_intermediate', 'gamelink_visitor');
$plugins->add_hook('showteam_user', 'gamelink_team');
$plugins->add_hook('showteam_end', 'gamelink_teamend');
$plugins->add_hook('member_register_agreement', 'gamelink_noregister');
$plugins->add_hook('member_register_start', 'gamelink_noregister');
$plugins->add_hook('member_do_register_start', 'gamelink_noregister');
$plugins->add_hook('usercp_password', 'gamelink_nopassword');
$plugins->add_hook('usercp_do_password_start', 'gamelink_nopassword');
$plugins->add_hook('usercp_email', 'gamelink_nopassword');
$plugins->add_hook('usercp_do_email_start', 'gamelink_nopassword');
$plugins->add_hook('usercp_changename_start', 'gamelink_nopassword');
$plugins->add_hook('usercp_do_changename_start', 'gamelink_nopassword');

function gamelink_info()
{
	return array(
		'name' => '8Ballers Game Link',
		'description' => 'One account for the game and the forum. Game moderators become Super Moderators and game admins become Administrators by themselves.',
		'website' => 'https://8ballers.org/', 'author' => '8Ballers.org', 'authorsite' => 'https://8ballers.org/',
		'version' => '1.0', 'codename' => 'gamelink', 'compatibility' => '18*'
	);
}
function gamelink_is_installed()
{
	global $db;
	return $db->field_exists('gameid', 'users');
}
function gamelink_install()
{
	global $db;
	// gameid = player number in the game (0 = not linked), gamemade = this account was made by the link, gamestaff = the link gave the staff group
	foreach (array('gameid' => 'int unsigned', 'gamemade' => 'smallint', 'gamestaff' => 'smallint') as $c => $t)
	{
		if (!$db->field_exists($c, 'users'))
		{
			$db->add_column('users', $c, $db->type === 'pgsql' ? "integer NOT NULL default '0'" : ($c === 'gameid' ? "int unsigned NOT NULL default '0'" : "tinyint(1) NOT NULL default '0'"));
		}
	}
}
function gamelink_uninstall()
{
	global $db;
	foreach (array('gameid', 'gamemade', 'gamestaff') as $c)
	{
		if ($db->field_exists($c, 'users'))
		{
			$db->drop_column('users', $c);
		}
	}
}
function gamelink_activate() { }
function gamelink_deactivate() { }

// ---------- Talking to the game (same server, private key) ----------
function gamelink_key()
{
	$k = trim((string)@file_get_contents('/etc/8ballers-mcp.key'));
	return strlen($k) >= 32 ? $k : '';
}
function gamelink_game($path, $data)
{
	$ch = curl_init(GAMELINK_GAME.$path);
	curl_setopt_array($ch, array(CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($data), CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 10,
		CURLOPT_HTTPHEADER => array('Content-Type: application/json', 'X-MCP-Key: '.gamelink_key())));
	$out = curl_exec($ch);
	$code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
	curl_close($ch);
	return $code === 200 && is_string($out) ? $out : '';
}
// The player from the game, checked before anything is saved. Returns null when something is wrong.
function gamelink_player($p)
{
	if (!is_array($p) || !isset($p['id'], $p['username'], $p['role']) || (int)$p['id'] < 1 || !preg_match('~^[A-Za-z0-9_]{1,30}$~', (string)$p['username']))
	{
		return null;
	}
	return array('id' => (int)$p['id'], 'username' => (string)$p['username'], 'nickname' => isset($p['nickname']) ? (string)$p['nickname'] : '',
		'avatar' => isset($p['avatar']) ? max(0, min(999, (int)$p['avatar'])) : 0, 'role' => in_array($p['role'], array('mod', 'admin'), true) ? $p['role'] : 'user');
}

// ---------- Accounts ----------
function gamelink_find($gameid)
{
	global $db;
	$q = $db->simple_select('users', '*', "gameid='".(int)$gameid."'", array('limit' => 1));
	$u = $db->fetch_array($q);
	return $u ? $u : null;
}
// Is this forum name free? $not = an account that may have it
function gamelink_taken($name, $not = 0)
{
	global $db;
	$q = $db->simple_select('users', 'uid', "LOWER(username)='".$db->escape_string(my_strtolower($name))."' AND uid<>'".(int)$not."'", array('limit' => 1));
	return (int)$db->fetch_field($q, 'uid');
}
function gamelink_handler($type)
{
	require_once MYBB_ROOT.'inc/functions_user.php';
	require_once MYBB_ROOT.'inc/datahandlers/user.php';
	return new UserDataHandler($type);
}
// Makes the forum account. Nobody knows its forum password: the player logs in with the game.
function gamelink_create($p)
{
	global $db;
	// Two tabs opened at the same moment must not make two accounts: the second one waits, then finds the first one's account
	$lock = strpos($db->type, 'mysql') === 0;
	if ($lock)
	{
		$db->query("SELECT GET_LOCK('gamelink_".(int)$p['id']."', 8)");
	}
	$u = gamelink_find($p['id']);
	if (!$u)
	{
		$u = gamelink_make($p);
	}
	if ($lock)
	{
		$db->query("SELECT RELEASE_LOCK('gamelink_".(int)$p['id']."')");
	}
	return $u;
}
function gamelink_make($p)
{
	global $db, $mybb;
	$name = $p['username'];
	for ($i = 0; $i < 20 && gamelink_taken($name); $i++)
	{
		$name = $p['username'].'_'.$p['id'].($i ? '_'.$i : '');
	}
	$pw = 'Gl7'.random_str(27);
	$mail = 'player'.$p['id'].'@example.invalid'; // not a real address: recovery emails stay private in the game
	$ip = my_inet_pton(get_ip());
	$h = gamelink_handler('insert');
	$h->set_data(array('username' => $name, 'password' => $pw, 'password2' => $pw, 'email' => $mail, 'email2' => $mail, 'usergroup' => GAMELINK_PLAYER, 'referrer' => '',
		'timezone' => $mybb->settings['timezoneoffset'], 'language' => '', 'regip' => $ip ? $ip : '', 'profile_fields' => array(), 'regdate' => TIME_NOW, 'lastactive' => TIME_NOW, 'lastvisit' => TIME_NOW,
		'options' => array('allownotices' => 0, 'hideemail' => 1, 'subscriptionmethod' => 0, 'receivepms' => 1, 'pmnotice' => 1, 'pmnotify' => 0, 'invisible' => 0, 'dstcorrection' => 2)));
	if (!$h->validate_user())
	{
		// Required profile fields or a banned-name list may get in the way
		return array('error' => strip_tags(implode(' ', $h->get_friendly_errors())));
	}
	$n = $h->insert_user();
	$db->update_query('users', array('gameid' => (int)$p['id'], 'gamemade' => 1), "uid='".(int)$n['uid']."'");
	return gamelink_find($p['id']);
}
// Gives the forum group that belongs to the game role. $event = staff have just changed the role in the game.
// Returns a line for the staff member who did it.
function gamelink_role($u, $role, $event)
{
	global $db, $cache;
	$uid = (int)$u['uid'];
	$groups = $cache->read('usergroups');
	$title = function ($g) use ($groups) { return isset($groups[$g]['title']) ? $groups[$g]['title'] : 'group '.$g; };
	$now = (int)$u['usergroup'];
	if (is_super_admin($uid))
	{
		return 'the site owner\'s forum group is never changed.';
	}
	if (!empty($groups[$now]['isbannedgroup']))
	{
		return 'they are banned there, so nothing was changed.';
	}
	$staff = array(GAMELINK_MOD, GAMELINK_ADMIN, 6);
	$want = $role === 'admin' ? GAMELINK_ADMIN : ($role === 'mod' ? GAMELINK_MOD : GAMELINK_PLAYER);
	if ($role !== 'user')
	{
		// Without an event, somebody you made a forum Administrator yourself stays one
		if ($now === $want || (!$event && $now === GAMELINK_ADMIN && empty($u['gamestaff'])))
		{
			return 'they are in '.$title($now).'.';
		}
		$db->update_query('users', array('usergroup' => $want, 'displaygroup' => 0, 'gamestaff' => 1), "uid='".$uid."'");
	}
	else
	{
		if (!$event && empty($u['gamestaff']))
		{
			return '';
		}
		$extra = array_diff(array_filter(array_map('intval', explode(',', (string)$u['additionalgroups']))), $staff);
		$new = in_array($now, $staff, true) ? $want : $now;
		$db->update_query('users', array('usergroup' => $new, 'displaygroup' => 0, 'gamestaff' => 0, 'additionalgroups' => implode(',', $extra)), "uid='".$uid."'");
		$want = $new;
	}
	if ($want !== GAMELINK_ADMIN && $db->table_exists('adminsessions'))
	{
		$db->delete_query('adminsessions', "uid='".$uid."'"); // an open Admin CP closes straight away
	}
	return 'moved to '.$title($want).'.';
}
// Name, display name and picture
function gamelink_copy($u, $p)
{
	global $db;
	$uid = (int)$u['uid'];
	$set = array();
	if (!empty($u['gamemade']) && strcasecmp($u['username'], $p['username']) !== 0 && strpos($u['username'], $p['username'].'_'.$p['id']) !== 0 && !gamelink_taken($p['username'], $uid))
	{
		$h = gamelink_handler('update');
		$h->set_data(array('uid' => $uid, 'username' => $p['username']));
		if ($h->validate_user())
		{
			$h->update_user();
		}
	}
	// The display name works with the 8Ballers Fancy Names plugin
	if (array_key_exists('fancyname', $u) && function_exists('fancynames_html'))
	{
		$nick = fancynames_clean($p['nickname']);
		$html = $nick === '' ? '' : fancynames_html($nick);
		if (strlen($html) <= 600 && $html !== $u['fancyname'])
		{
			$set['fancyname'] = $db->escape_string($html);
		}
	}
	// The picture from the game, unless they picked their own on the forum
	if ($u['avatar'] === '' || strpos($u['avatar'], '/game-') !== false)
	{
		$file = 'uploads/avatars/game-v4-'.$p['avatar'].'.webp'; // v4: the 3D pool avatars, facing straight
		if (!is_file(MYBB_ROOT.$file))
		{
			$pic = gamelink_game('/api/forum/picture', array('n' => $p['avatar']));
			if (strlen($pic) > 100 && substr($pic, 0, 4) === 'RIFF')
			{
				@file_put_contents(MYBB_ROOT.$file, $pic);
			}
		}
		if (is_file(MYBB_ROOT.$file) && strpos($u['avatar'], $file) === false)
		{
			$set['avatar'] = './'.$file;
			$set['avatardimensions'] = '100|100';
			$set['avatartype'] = 'upload';
		}
	}
	if ($set)
	{
		$db->update_query('users', $set, "uid='".$uid."'");
	}
}
function gamelink_login($u)
{
	global $db, $session;
	my_setcookie('sid', $session->sid, -1, true);
	$db->update_query('sessions', array('uid' => (int)$u['uid']), "sid='".$db->escape_string($session->sid)."'");
	my_setcookie('mybbuser', (int)$u['uid'].'_'.$u['loginkey'], null, true, 'lax');
}

// ---------- What members see ----------
// "Game MCP" next to "Mod CP" at the top. Only staff who can use the Mod CP can open the Game MCP, so only they get the link.
function gamelink_mcplink()
{
	global $templates;
	$t = 'header_welcomeblock_member_moderator';
	if (is_file(MYBB_ROOT.'mcp.php') && isset($templates->cache[$t]) && strpos($templates->cache[$t], 'mcp.php"') === false)
	{
		$templates->cache[$t] .= '<li><a href="{$mybb->settings[\'bburl\']}/mcp.php" class="modcp">Game MCP</a></li>';
	}
}
// The Forum Team page: the forum's first admin account (made when the forum was installed, and not a player) is left out when an
// admin with a game account is on the list, so the same person is not shown twice. The account itself is not changed.
function gamelink_team()
{
	global $db, $user;
	static $hide = null;
	if ($hide === null)
	{
		$hide = array();
		$linked = 0;
		$q = $db->simple_select('users', 'uid,gameid', "usergroup='".GAMELINK_ADMIN."'");
		while ($u = $db->fetch_array($q))
		{
			if ((int)$u['gameid'] > 0)
			{
				$linked++;
			}
			else
			{
				$hide[(int)$u['uid']] = 1;
			}
		}
		if (!$linked)
		{
			$hide = array();
		}
	}
	if (isset($hide[(int)$user['uid']]))
	{
		$user['username'] = '<!--gl-hide-->';
	}
}
function gamelink_teamend()
{
	global $grouplist;
	$out = preg_replace('~<tr\b[^>]*>(?:(?!<tr\b|</tr>).)*<!--gl-hide-->.*?</tr>~s', '', (string)$grouplist);
	if ($out !== null)
	{
		$grouplist = $out;
	}
}
// A visitor who tries something that needs an account sees two clear buttons, not a list of reasons and a login that does not work for players
function gamelink_visitor()
{
	global $mybb, $templates;
	if (empty($mybb->user['uid']))
	{
		if (THIS_SCRIPT === 'member.php' && in_array($mybb->get_input('action'), array('register', 'do_register', 'coppa_form'), true))
		{
			gamelink_noregister(); // before the forum shows a message of its own
		}
		$templates->cache['error_nopermission'] = '<style type="text/css">#guestNote{display:none}</style><div style="text-align:center;padding:14px 10px;line-height:1.8"><strong style="font-size:16px">You need an account to do that</strong><br />'.
			'The forum and the 8Ballers.org game share <strong>one free account</strong>. It takes a few seconds, and then you come straight back here.<br />'.gamelink_buttons().'</div>';
	}
}
function gamelink_buttons()
{
	$css = 'display:inline-block;margin:4px 5px;padding:4px 14px;border:1px solid #1d2a50;border-radius:4px;color:#fff;text-decoration:none;font-weight:bold;background:';
	return '<a href="/?forum=1&amp;join=1" style="'.$css.'#2f7d32">Create your free account</a> <a href="/?forum=1" style="'.$css.'#2a3b6c">Log in</a>';
}
function gamelink_noregister()
{
	global $mybb;
	if (empty($mybb->user['uid']))
	{
		header('Location: /?forum=1&join=1'); // straight to the form that makes the one account
		exit;
	}
	error('The forum uses your <strong>8Ballers.org game account</strong>, so there is nothing to sign up for here.<br /><br /><a href="/?forum=1&amp;join=1"><strong>Make a free game account</strong></a> or <a href="/?forum=1"><strong>log in to the game</strong></a>, and you will be logged in here too.', 'Join 8Ballers.org');
}
function gamelink_nopassword()
{
	global $mybb;
	if (!empty($mybb->user['gamemade']))
	{
		error('Your forum account is part of your <strong>game account</strong>. To change your username, password or email, open the game and go to <strong>Options</strong>.', 'Change it in the game');
	}
}
/**
 * The 8Ballers Modern theme leaves small empty boxes (class "ava") next to names on the pages where the forum has no pictures:
 * messages, forum team, who is online and the Mod CP. This puts the member's picture in each box.
 */
function gamelink_pictures($page)
{
	global $db;
	if (strpos($page, 'class="ava') === false)
	{
		return $page;
	}
	// data-u is the member's number. data-next means: the member is the first profile link after the box.
	$box = '~<i class="(ava[^"]*)" (?:data-u="(\d*)"|data-next="1")></i>(?=((?:(?!<i class="ava|</tr>).){0,600}))~s';
	$who = function ($m)
	{
		if ($m[2] !== '')
		{
			return (int)$m[2];
		}
		return preg_match('~href="[^"]*(?:action=profile&(?:amp;)?uid=|user-)(\d+)~', $m[3], $l) ? (int)$l[1] : 0;
	};
	if (!preg_match_all($box, $page, $all, PREG_SET_ORDER))
	{
		return $page;
	}
	$ids = array_filter(array_unique(array_map($who, $all)));
	if (!$ids)
	{
		return $page;
	}
	$pics = array();
	$q = $db->simple_select('users', 'uid,avatar', 'uid IN ('.implode(',', $ids).')');
	while ($u = $db->fetch_array($q))
	{
		if ($u['avatar'] !== '')
		{
			$a = format_avatar($u['avatar']);
			$pics[(int)$u['uid']] = $a['image'];
		}
	}
	$out = preg_replace_callback($box, function ($m) use ($who, $pics)
	{
		$id = $who($m);
		return '<i class="'.$m[1].'">'.(isset($pics[$id]) ? '<img src="'.$pics[$id].'" alt="" />' : '').'</i>';
	}, $page);
	return $out === null ? $page : $out;
}
function gamelink_page($page)
{
	global $mybb;
	if (defined('IN_ADMINCP') || !isset($mybb->user['uid']) || stripos($page, '</body>') === false)
	{
		return $page;
	}
	$page = gamelink_pictures($page);
	$page = str_replace('href="/privacy"', 'href="/privacy.html"', $page); // the Privacy link at the bottom of the 8Ballers Classic theme
	$uid = (int)$mybb->user['uid'];
	if ($uid === 0)
	{
		// The green line for visitors
		$page = preg_replace('~(<div id="guestNote")>.*?</div>~s', '$1 style="font-size:13px;line-height:1.9">The forum and the game share <u>one free account</u>. New here, or already playing? '.gamelink_buttons().'</div>', $page, 1);
		if (THIS_SCRIPT === 'member.php')
		{
			// The forum's own login page, for the few accounts that were made on the forum
			$page = preg_replace('~<form action="member.php" method="post">(?=\s*(?:<!--.*?-->\s*)*<table)~', '<p style="text-align:center"><strong>Do you play on 8Ballers.org?</strong> Use the <strong>Log in</strong> button above, not this form. This form is only for older accounts that were made on the forum.</p>$0', $page, 1);
		}
		// Log in and Register links go to the game. The forum's own login page still works for you: type member.php?action=login
		$page = preg_replace('~href="[^"]*member\.php\?action=login"~', 'href="/?forum=1"', preg_replace('~href="[^"]*member\.php\?action=register"~', 'href="/?forum=1&amp;join=1"', $page));
		$page = preg_replace_callback('~<a\b[^>]*\bclass="(login|register)"[^>]*>(.*?)</a>~s', function ($m)
		{
			return '<a href="/?forum=1'.($m[1] === 'register' ? '&amp;join=1' : '').'" class="'.$m[1].'">'.$m[2].'</a>';
		}, $page);
	}
	$js = '<script type="text/javascript">window.GameLink='.json_encode(array('uid' => $uid, 'game' => $uid && isset($mybb->user['gameid']) ? (int)$mybb->user['gameid'] : 0,
		'post' => $mybb->post_code, 'out' => $uid ? $mybb->user['logoutkey'] : '', 'url' => 'gamelink.php'), JSON_HEX_TAG | JSON_HEX_AMP).';'.gamelink_js().'</script>';
	$i = strripos($page, '</body>');
	return substr($page, 0, $i).$js.substr($page, $i);
}
function gamelink_js()
{
	return <<<'JS'
(function(){
var L=window.GameLink,S,K;
try{S=window.localStorage;K=window.sessionStorage;S.getItem('x');K.getItem('x')}catch(e){return}
function game(){try{var t=S.getItem('pool_token');return t?Number(JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).uid)||0:0}catch(e){return 0}}
function send(d,done){var x=new XMLHttpRequest(),b=[];d.my_post_key=L.post;for(var k in d)b.push(k+'='+encodeURIComponent(d[k]));x.open('POST',L.url);x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');x.setRequestHeader('X-Game-Link','1');
x.onload=function(){var j=null;try{j=JSON.parse(x.responseText)}catch(e){}done(j||{})};x.onerror=function(){done({})};x.send(b.join('&'))}
var g=game();
function bar(text,list){var d=document.createElement('div'),s=document.createElement('span');d.id='gameLinkBar';d.style.cssText='position:relative;z-index:50;padding:12px 16px;background:#16247f;border-bottom:2px solid #f0b010;color:#fff;font:15px/1.5 "Segoe UI",Arial,sans-serif;text-align:center';s.textContent=text;d.appendChild(s);
list.forEach(function(b){var a=document.createElement('button');a.type='button';a.textContent=b[0];a.style.cssText='margin:3px 0 3px 12px;padding:6px 14px;border:0;border-radius:8px;background:'+(b[2]?'#3d4a9c':'#f0b010')+';color:'+(b[2]?'#fff':'#1a1000')+';font:700 14px "Segoe UI",Arial,sans-serif;cursor:pointer';a.onclick=b[1];d.appendChild(a)});
var o=document.getElementById('gameLinkBar');if(o)o.remove();document.body.insertBefore(d,document.body.firstChild)}
function go(extra){extra=extra||{};extra.token=S.getItem('pool_token');send(extra,function(j){
if(j.ok){S.setItem('gl_in',String(g));K.setItem('gl_try',String((Number(K.getItem('gl_try'))||0)+1));location.reload();return}
if(j.ask==='connect')return bar('Your game account '+j.game+' and your forum account '+j.forum+' are not connected yet.',[['Connect them',function(){go({connect:1})}],['Not now',function(){K.setItem('gl_no',String(g));document.getElementById('gameLinkBar').remove()},1]]);
if(j.ask==='taken')return bar('There is already an older forum account called '+j.name+'. Is it yours?',[['Yes, log in to it once',function(){location.href='member.php?action=login'}],['No, make me a new one',function(){go({make:1})}]]);
if(!j.error){K.setItem('gl_try',String((Number(K.getItem('gl_try'))||0)+1));return}K.setItem('gl_no',String(g));bar(j.error,[['Close',function(){document.getElementById('gameLinkBar').remove()},1]])})}
if(g){if(L.uid&&L.game===g){K.removeItem('gl_try');K.removeItem('gl_no')}
else if(K.getItem('gl_no')!==String(g)&&(Number(K.getItem('gl_try'))||0)<4&&!/action=(login|do_login|logout)/.test(location.search))go()}
else if(L.uid&&L.game&&S.getItem('gl_in')===String(L.game)){S.removeItem('gl_in');send({leave:L.out},function(j){if(j.ok)location.reload()})}
// Logging out of the forum logs out of the game too, because it is one account
document.addEventListener('click',function(e){var a=e.target.closest?e.target.closest('a[href*="action=logout"]'):null;if(a&&g&&L.game===g){S.removeItem('pool_token');S.removeItem('gl_in')}});
if(!g&&!L.uid&&!/action=(login|do_login)/.test(location.search)&&!K.getItem('gl_hide'))bar('Play on 8Ballers.org? Log in to the game and you are logged in here too.',[['Log in',function(){location.href='/?forum=1'}],['Join free',function(){location.href='/?forum=1&join=1'}],['Hide',function(){K.setItem('gl_hide','1');document.getElementById('gameLinkBar').remove()},1]]);
})();
JS;
}
