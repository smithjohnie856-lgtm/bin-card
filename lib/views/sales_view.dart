import 'package:flutter/material.dart';
import '../models/business_models.dart';
import '../services/analysis_service.dart';
import '../services/database_service.dart';
import '../services/unit_service.dart';
import 'app_shell.dart';

/// Sales Log = price list. For every product the user types the PACK SIZE with its
/// unit (250ml, 1kg, 500g ...) and the price of that pack. The system understands
/// the units, can work out the prices of other sizes automatically, and uses the
/// price per ml / g to calculate sales from the Inventory Log.
class SalesView extends StatelessWidget {
  final List<Sale> items;
  final List<Inventory> inventory;
  final VoidCallback onChanged;
  const SalesView({super.key, required this.items, required this.inventory, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final lines = StockCalc.lines(items, inventory);
    final total = lines.fold<double>(0, (s, l) => s + l.revenue);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Sales Log'),
        actions: [
          IconButton(
            icon: const Icon(Icons.delete_sweep_outlined),
            tooltip: 'Futa Zote',
            onPressed: items.isEmpty ? null : () => _clearAll(context),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
        children: [
          if (lines.isEmpty)
            const Padding(padding: EdgeInsets.symmetric(vertical: 40), child: Center(child: Text('Hakuna taarifa bado. Bonyeza + kuongeza.')))
          else
            Container(
              padding: const EdgeInsets.all(14),
              margin: const EdgeInsets.only(bottom: 10),
              decoration: BoxDecoration(color: const Color(0xFFD8E5F4), borderRadius: BorderRadius.circular(10)),
              child: Row(children: [
                const Expanded(child: Text('JUMLA YA MAUZO', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold))),
                Text(money(total), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF174A7E))),
              ]),
            ),
          ...lines.map((l) => _card(context, l)),
        ],
      ),
      floatingActionButton: FloatingActionButton(onPressed: () => _editor(context), child: const Icon(Icons.add)),
    );
  }

  /// "nusu ya 250ml", "robo ya 250ml" or "sawia na 250ml" for a calculated price.
  static String _basisText(Sale s, List<Sale> all) {
    final fam = s.measure.family;
    final orig = all.where((e) => !e.isCalculated && e.measure.family == fam).toList()..sort((a, b) => b.measure.base.compareTo(a.measure.base));
    if (orig.isEmpty) return 'Imehesabiwa';
    var r = orig.first;
    final src = s.sourceMeasure;
    if (src != null) {
      for (final o in orig) {
        if ((o.measure.base - src.base).abs() < 1e-9) {
          r = o;
          break;
        }
      }
    }
    final ratio = s.measure.base / r.measure.base;
    final rl = r.measure.label;
    if ((ratio - 0.5).abs() < 1e-6) return 'Imehesabiwa: nusu ya $rl';
    if ((ratio - 0.25).abs() < 1e-6) return 'Imehesabiwa: robo ya $rl';
    if ((ratio - 2).abs() < 1e-6) return 'Imehesabiwa: mara 2 ya $rl';
    return 'Imehesabiwa: sawia na $rl';
  }

  Widget _card(BuildContext context, ProductLine l) {
    final u = l.unitLabel;
    final prices = List<Sale>.from(l.prices)
      ..sort((a, b) {
        final f = a.measure.family.index.compareTo(b.measure.family.index);
        return f != 0 ? f : b.measure.base.compareTo(a.measure.base);
      });
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(l.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold))),
            if (l.hasPrice && l.hasInventory && !l.unitMismatch) Text(money(l.revenue), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF174A7E))),
          ]),
          const SizedBox(height: 6),
          if (prices.isEmpty)
            InkWell(
              onTap: () => _editor(context, presetName: l.name),
              child: const Padding(
                padding: EdgeInsets.symmetric(vertical: 4),
                child: Text('Bonyeza kuweka ukubwa wa pack na bei.', style: TextStyle(color: Color(0xFFB07A00), fontSize: 12)),
              ),
            )
          else ...[
            const Text('Bei kwa ukubwa wa pack:', style: TextStyle(fontSize: 11, color: Colors.black54)),
            ...prices.map((s) => InkWell(
                  onTap: () => _editor(context, existing: s),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 5),
                    child: Row(children: [
                      SizedBox(width: 84, child: Text(s.measure.label, style: const TextStyle(fontWeight: FontWeight.w600))),
                      SizedBox(width: 110, child: Text(money(s.unitPrice))),
                      Expanded(
                        child: Text(s.isCalculated ? _basisText(s, l.prices) : 'Asili (umeweka mwenyewe)',
                            style: TextStyle(fontSize: 11, color: s.isCalculated ? const Color(0xFF7A5A00) : Colors.black54)),
                      ),
                      const Icon(Icons.edit_outlined, size: 14, color: Colors.black38),
                    ]),
                  ),
                )),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => _editor(context, presetName: l.name),
                icon: const Icon(Icons.add, size: 16),
                label: const Text('Ongeza ukubwa mwingine'),
              ),
            ),
          ],
          if (prices.isNotEmpty) ...[
            const Divider(height: 14),
            if (l.unitMismatch)
              Text('Stock inahesabiwa kwa ${l.unitMeasure.countLabel} (${l.unitMeasure.familyName}) lakini bei ziko kwa kipimo kingine. Badilisha kipimo cha stock kwenye Inventory Log.', style: const TextStyle(color: Color(0xFFB0453B), fontSize: 12))
            else if (!l.hasInventory)
              const Text('Bidhaa hii haipo kwenye Inventory Log, kwa hiyo mauzo hayajahesabiwa. Iweke huko (opening na closing).', style: TextStyle(color: Color(0xFFB07A00), fontSize: 12))
            else ...[
              Text('Opening ${StockCalc.qty(l.opening)}  •  Closing ${StockCalc.qty(l.closing)}  •  Zimeuzwa ${StockCalc.qty(l.sold)} $u${l.soldNormalized.isEmpty ? '' : ' (= ${l.soldNormalized})'}'),
              const SizedBox(height: 2),
              Text('${StockCalc.qty(l.sold)} $u × ${money(l.price)} = ${money(l.revenue)}', style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF174A7E))),
              if (l.closingAboveOpening)
                const Text('Closing ni kubwa kuliko Opening: hakuna mauzo yaliyohesabiwa. Kagua namba.', style: TextStyle(color: Color(0xFFB0453B), fontSize: 12)),
            ],
          ],
        ]),
      ),
    );
  }

  Future<void> _clearAll(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Futa Sales Log Zote?'),
        content: const Text('Taarifa zote za sasa zitahifadhiwa kwanza kwenye "Rekodi za Hesabu" (menu ya juu), kisha zitafutwa kwenye log hii. Endelea?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('GHAIRI')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('FUTA')),
        ],
      ),
    );
    if (ok == true) {
      final title = 'Sales Log - ${DateTime.now().toIso8601String().substring(0, 16).replaceFirst('T', ' ')}';
      await DatabaseService.instance.archiveCurrentState(title);
      await DatabaseService.instance.clearSales();
      onChanged();
    }
  }

  /// Other sizes the system will calculate: ½, ¼, ×2 and any sizes typed by hand.
  static List<_Extra> _extras(Measure main, double price, Set<String> chips, String typed) {
    final out = <_Extra>[];
    final seen = <double>{main.base};
    void add(Measure m) {
      if (m.family != main.family || seen.contains(m.base)) return;
      seen.add(m.base);
      out.add(_Extra(m, (price * m.base / main.base).roundToDouble()));
    }
    if (chips.contains('half')) add(UnitService.fromBase(main.base / 2, main.family));
    if (chips.contains('quarter')) add(UnitService.fromBase(main.base / 4, main.family));
    if (chips.contains('double')) add(UnitService.fromBase(main.base * 2, main.family));
    for (final part in RegExp(r'(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)').allMatches(typed)) {
      final m = UnitService.parse(part.group(0));
      if (m != null) add(m);
    }
    return out;
  }

  Future<void> _editor(BuildContext context, {Sale? existing, String? presetName}) async {
    final item = TextEditingController(text: existing?.item ?? presetName ?? '');
    final size = TextEditingController(text: existing?.measure.label ?? '');
    final price = TextEditingController(text: existing != null ? StockCalc.qty(existing.unitPrice) : '');
    final more = TextEditingController();
    final chips = <String>{};
    final action = await showDialog<String>(
      context: context,
      builder: (_) => StatefulBuilder(
        builder: (ctx, setLocal) {
          final m = UnitService.parse(size.text);
          final p = double.tryParse(price.text.trim().replaceAll(',', '')) ?? 0;
          final extras = (existing == null && m != null && p > 0) ? _extras(m, p, chips, more.text) : <_Extra>[];
          return AlertDialog(
            title: Text(existing == null ? 'Sales Log - Ongeza Bei' : 'Sales Log - Hariri Bei'),
            content: SizedBox(
              width: 420,
              child: SingleChildScrollView(
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  TextField(controller: item, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Jina la Bidhaa', helperText: 'Liandike sawa na ilivyo kwenye Inventory Log.')),
                  const SizedBox(height: 12),
                  TextField(
                    controller: size,
                    onChanged: (_) => setLocal(() {}),
                    decoration: InputDecoration(
                      labelText: 'Ukubwa wa pack (mf. 250ml, 1kg, 500g, 1l)',
                      helperText: size.text.trim().isEmpty
                          ? 'Units zinazotambulika: ml, l, g, kg, pcs, pack'
                          : m == null
                              ? 'Sijaelewa kipimo hiki. Tumia: ml, l, g, kg, pcs, pack'
                              : 'Nimeelewa: ${UnitService.num(m.amount)} ${m.unit} = ${UnitService.pretty(m.base, m.family)} • kipimo cha ${m.familyName}',
                      helperMaxLines: 2,
                      helperStyle: TextStyle(color: size.text.trim().isEmpty ? null : (m == null ? const Color(0xFFB0453B) : const Color(0xFF2E7D32))),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: price,
                    onChanged: (_) => setLocal(() {}),
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: InputDecoration(labelText: 'Bei ya pack hiyo${m == null ? '' : ' (${m.label})'} (TZS)'),
                  ),
                  if (existing == null) ...[
                    const SizedBox(height: 16),
                    const Text('Hesabu bei za ukubwa mwingine kiotomatiki:', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 6),
                    Wrap(spacing: 8, children: [
                      for (final c in const [('half', 'Nusu (½)'), ('quarter', 'Robo (¼)'), ('double', 'Mara 2 (×2)')])
                        FilterChip(
                          label: Text(c.$2),
                          selected: chips.contains(c.$1),
                          onSelected: (v) => setLocal(() => v ? chips.add(c.$1) : chips.remove(c.$1)),
                        ),
                    ]),
                    TextField(
                      controller: more,
                      onChanged: (_) => setLocal(() {}),
                      decoration: const InputDecoration(labelText: 'Ukubwa mwingine (mf. 125ml, 62.5ml)', hintText: '125ml, 62.5ml'),
                    ),
                    if (extras.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      const Text('Zitaongezwa:', style: TextStyle(fontSize: 12, color: Colors.black54)),
                      ...extras.map((e) => Text('${e.measure.label}  →  ${money(e.price)}  (imehesabiwa)', style: const TextStyle(fontSize: 13))),
                    ],
                  ] else if (existing.isCalculated)
                    const Padding(
                      padding: EdgeInsets.only(top: 10),
                      child: Text('Bei hii ilihesabiwa na mfumo. Ukiihifadhi hapa itakuwa bei ya asili uliyoiweka mwenyewe.', style: TextStyle(fontSize: 12, color: Colors.black54)),
                    ),
                ]),
              ),
            ),
            actions: [
              if (existing != null)
                TextButton(onPressed: () => Navigator.pop(ctx, 'delete'), style: TextButton.styleFrom(foregroundColor: Colors.red), child: const Text('FUTA')),
              TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('GHAIRI')),
              FilledButton(onPressed: () => Navigator.pop(ctx, 'save'), child: const Text('HIFADHI')),
            ],
          );
        },
      ),
    );
    if (!context.mounted) return;
    if (action == 'save') {
      final name = item.text.trim();
      final measure = UnitService.parse(size.text);
      final p = double.tryParse(price.text.trim().replaceAll(',', '')) ?? 0;
      if (name.isEmpty) {
        _say(context, 'Andika jina la bidhaa.');
        return;
      }
      if (measure == null) {
        _say(context, 'Andika ukubwa wa pack na kipimo, mfano 250ml, 1kg, 500g.');
        return;
      }
      if (p <= 0) {
        _say(context, 'Andika bei iliyo sahihi (kubwa kuliko 0).');
        return;
      }
      bool same(Sale x) => StockCalc.key(x.item) == StockCalc.key(name) && x.measure.family == measure.family && (x.measure.base - measure.base).abs() < 1e-9;
      if (items.any((x) => x.id != existing?.id && same(x))) {
        _say(context, '"$name" ukubwa ${measure.label} tayari una bei. Ihariri badala ya kuiongeza tena.');
        return;
      }
      final sale = Sale(
        id: existing?.id,
        date: existing?.date ?? DateTime.now().toIso8601String().substring(0, 10),
        item: name,
        unitPrice: p,
        saleUnit: existing?.saleUnit ?? 'unit',
        packAmount: measure.amount,
        packUnit: measure.unit,
        priceBasis: 'original',
        quantity: existing?.quantity ?? 0,
        productUnitCost: existing?.productUnitCost ?? 0,
      );
      final db = DatabaseService.instance;
      if (existing == null) {
        await db.addSale(sale);
        for (final e in _extras(measure, p, chips, more.text)) {
          if (items.any((x) => same2(x, name, e.measure))) continue;
          await db.addSale(Sale(
            date: sale.date,
            item: name,
            unitPrice: e.price,
            packAmount: e.measure.amount,
            packUnit: e.measure.unit,
            priceBasis: 'calculated@${measure.label}',
          ));
        }
      } else {
        await db.updateSale(sale);
      }
      onChanged();
    } else if (action == 'delete' && existing?.id != null) {
      await DatabaseService.instance.deleteSale(existing!.id!);
      onChanged();
    }
  }

  static bool same2(Sale x, String name, Measure m) =>
      StockCalc.key(x.item) == StockCalc.key(name) && x.measure.family == m.family && (x.measure.base - m.base).abs() < 1e-9;

  void _say(BuildContext context, String msg) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
}

class _Extra {
  final Measure measure;
  final double price;
  const _Extra(this.measure, this.price);
}
